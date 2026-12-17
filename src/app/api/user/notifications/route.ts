import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import {
  callBackend,
  readSessionUserId,
  toResponse,
  unauthorized,
} from '@/lib/api/server';

const notificationBody = z.object({
  emailDigest: z.boolean().optional(),
  productUpdates: z.boolean().optional(),
  ticketSales: z.boolean().optional(),
  settlementAlerts: z.boolean().optional(),
  marketing: z.boolean().optional(),
});

type NotificationState = z.infer<typeof notificationBody>;

export async function PATCH(request: NextRequest) {
  const userId = await readSessionUserId(request);
  if (!userId) return unauthorized();

  const raw = await request.json().catch(() => null);
  const parsed = notificationBody.safeParse(raw);

  if (!parsed.success) {
    return NextResponse.json(
      {
        message: 'The notification settings could not be read.',
        fields: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 422 },
    );
  }

  const changes = Object.entries(parsed.data).filter(
    (entry): entry is [keyof NotificationState, boolean] => entry[1] !== undefined,
  );

  if (changes.length === 0) {
    return NextResponse.json(
      {
        message: 'Nothing to change.',
        fields: [{ field: 'form', message: 'Send at least one notification setting to change it' }],
      },
      { status: 422 },
    );
  }

  try {
    const updated = await callBackend<Partial<NotificationState>>('/user/notifications', {
      userId,
      ...Object.fromEntries(changes),
    });

    // Return only values we actually know: an omitted field from the backend
    // must leave the caller's stored value untouched instead of turning it off.
    const response: NotificationState = {};
    for (const key of Object.keys(notificationBody.shape) as Array<keyof NotificationState>) {
      const value = updated[key];
      if (typeof value === 'boolean') response[key] = value;
    }

    return NextResponse.json(response, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toResponse(error);
  }
}
