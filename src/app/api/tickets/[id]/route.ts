import { NextResponse, type NextRequest } from 'next/server';
import {
  BackendError,
  forwardToBackend,
  readSessionUserId,
  toResponse,
  unauthorized,
} from '@/lib/api/server';
import type { Ticket } from '@/types';
import { z } from 'zod';
import { signTicketPayload, signingSecret } from '@/lib/ticket-signing';

type Params = { params: Promise<{ id: string }> };

const ticketSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  tierId: z.string(),
  ownerId: z.string(),
  status: z.enum(['valid', 'used', 'refunded', 'transferred']),
  escrowId: z.string().optional(),
  issuedAt: z.string(),
  usedAt: z.string().optional(),
});

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('transfer'), recipient: z.string().trim().min(3).max(256) }),
  z.object({ action: z.literal('refund'), reason: z.string().trim().min(1).max(1000) }),
]);

/** POST /api/tickets/[id]: transfer the ticket or request a refund for it. */
export async function POST(request: NextRequest, { params }: Params) {
  const userId = await readSessionUserId(request);
  if (!userId) return unauthorized();
  const { id } = await params;
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: 'Invalid request.' }, { status: 400 });
  }
  const path = parsed.data.action === 'transfer' ? 'transfer' : 'refund-requests';
  try {
    const result = await forwardToBackend<unknown>(
      `/tickets/${encodeURIComponent(id)}/${path}`,
      { method: 'POST', body: JSON.stringify({ ...parsed.data, ownerId: userId }) },
    );
    return NextResponse.json(result ?? {}, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof BackendError && (error.status === 403 || error.status === 404)) {
      return notFound();
    }
    return toResponse(error);
  }
}

function notFound() {
  return NextResponse.json(
    { message: 'Ticket not found.' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: NextRequest, { params }: Params) {
  const userId = await readSessionUserId(request);
  if (!userId) return unauthorized();

  const { id } = await params;
  if (!id.trim()) return notFound();

  const query = new URLSearchParams({ ownerId: userId });
  try {
    const ticket = await forwardToBackend<unknown>(
      `/tickets/${encodeURIComponent(id)}?${query}`,
      { method: 'GET' },
    );
    const parsed = ticketSchema.safeParse(ticket);

    if (!parsed.success || parsed.data.ownerId !== userId) return notFound();
    const secret = signingSecret();
    const signedPayload = secret
      ? signTicketPayload({ tid: parsed.data.id, eid: parsed.data.eventId }, secret)
      : undefined;
    return NextResponse.json({ ...(parsed.data satisfies Ticket), signedPayload }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof BackendError && error.status === 403) return notFound();
    if (error instanceof BackendError && error.status === 404) return notFound();
    return toResponse(error);
  }
}
