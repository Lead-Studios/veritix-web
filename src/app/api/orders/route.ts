import { NextResponse, type NextRequest } from 'next/server';
import type { OrderStatus } from '@/types';
import { z } from 'zod';
import {
  forwardToBackend,
  readSessionUserId,
  toResponse,
  unauthorized,
} from '@/lib/api/server';
import { findEventById } from '@/lib/events';
import { usdMinorToStroops } from '@/lib/xlm-quote';

const draftSchema = z.object({
  eventId: z.string().min(1),
  buyerAddress: z.string().regex(/^G[A-Z2-7]{55}$/),
  lines: z
    .array(z.object({ tierId: z.string().min(1), quantity: z.number().int().min(1).max(4) }))
    .min(1)
    .max(20),
  buyer: z
    .object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email() })
    .optional(),
});

/**
 * Order and escrow endpoints used by the checkout payment step.
 *
 *   POST   /api/orders          create the order and its escrow, returning the
 *                                unsigned payment envelope to hand to the wallet
 *   PATCH  /api/orders          submit the signed envelope and move the order along
 *   GET    /api/orders?id=..    read one order's current status, so checkout can
 *                                poll until the transaction confirms
 *   GET    /api/orders          list the session user's orders (no `id`)
 *
 * This route is a thin server-side proxy. Escrow creation needs the platform's
 * Stellar secret key, which must never reach the browser, and the backend owns
 * order persistence — so the frontend asks here and this handler signs nothing.
 * An order stays `pending` until the backend reports the transaction confirmed;
 * nothing marks it paid early.
 *
 * Every handler requires an authenticated signed session cookie —
 * escrow orders are addressed to a Stellar wallet, but they still belong to the
 * signed-in buyer who initiated checkout.
 */

interface OrderRecord {
  id: string;
  status: OrderStatus;
  /** Set once escrow creation succeeds. */
  escrowId: string;
  /** Unsigned envelope for the buyer's wallet to sign. */
  paymentXdr?: string;
  buyerId?: string;
  createdAt: string;
}

function badRequest(message: string) {
  return NextResponse.json({ message }, { status: 400 });
}

/** Create the order and its escrow, and return the envelope the wallet signs. */
export async function POST(request: NextRequest) {
  const sessionUserId = await readSessionUserId(request);
  if (!sessionUserId) return unauthorized();

  const parsed = draftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return badRequest('An order needs an eventId, a buyerAddress and valid ticket lines');
  }
  const draft = parsed.data;

  // The amount is never taken from the client: price the lines here.
  const event = findEventById(draft.eventId);
  if (!event) return badRequest('Unknown event');
  let totalMinor = 0;
  for (const line of draft.lines) {
    const tier = event.tiers.find((candidate) => candidate.id === line.tierId);
    if (!tier) return badRequest(`Unknown ticket tier: ${line.tierId}`);
    totalMinor += tier.priceMinor * line.quantity;
  }
  const amountStroops = usdMinorToStroops(totalMinor).toString();

  try {
    // The backend opens the escrow account and prepares the payment envelope.
    const order = await forwardToBackend<OrderRecord>('/orders', {
      method: 'POST',
      body: JSON.stringify({
        eventId: draft.eventId,
        buyerId: sessionUserId,
        buyerAddress: draft.buyerAddress,
        amountStroops,
        lines: draft.lines,
        buyer: draft.buyer,
        // The order is only ever created in a pending state.
        status: 'pending' satisfies OrderStatus,
      }),
    });

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    return toResponse(error);
  }
}

/** Submit the wallet-signed envelope. The order moves on, but never to `paid`. */
export async function PATCH(request: NextRequest) {
  const sessionUserId = await readSessionUserId(request);
  if (!sessionUserId) return unauthorized();

  const body = (await request.json().catch(() => null)) as {
    orderId?: string;
    signedXdr?: string;
  } | null;

  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
  const signedXdr = typeof body?.signedXdr === 'string' ? body.signedXdr : '';

  if (!orderId || !signedXdr) {
    return badRequest('Submitting a payment needs an orderId and a signedXdr');
  }
  // Validate the shape of the client-supplied id so it cannot inject path
  // segments or traversal sequences into the backend URL.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(orderId) || orderId.includes('..')) {
    return badRequest('Invalid orderId');
  }

  try {
    const order = await forwardToBackend<OrderRecord>(`/orders/${encodeURIComponent(orderId)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ signedXdr, buyerId: sessionUserId }),
    });

    return NextResponse.json(order);
  } catch (error) {
    return toResponse(error);
  }
}

/**
 * With `?id=`, the current status of that one order (checkout polls this
 * until the transaction confirms). Without it, the session user's orders.
 */
export async function GET(request: NextRequest) {
  const sessionUserId = await readSessionUserId(request);
  if (!sessionUserId) return unauthorized();

  const orderId = request.nextUrl.searchParams.get('id')?.trim();

  try {
    if (orderId) {
      const order = await forwardToBackend<OrderRecord>(
        `/orders/${encodeURIComponent(orderId)}?buyerId=${encodeURIComponent(sessionUserId)}`,
        { method: 'GET' },
      );
      if (order.buyerId && order.buyerId !== sessionUserId) {
        return NextResponse.json(
          { message: 'You do not have access to this order.' },
          { status: 403 },
        );
      }
      return NextResponse.json(order);
    }

    const orders = await forwardToBackend<OrderRecord[]>(
      `/orders?buyerId=${encodeURIComponent(sessionUserId)}`,
      { method: 'GET' },
    );
    return NextResponse.json(orders);
  } catch (error) {
    return toResponse(error);
  }
}
