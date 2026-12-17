import { NextResponse, type NextRequest } from 'next/server';
import { findOwnedEvent, transitionEvent, type EventAction } from '@/lib/events';
import { readSessionUserId, unauthorized } from '@/lib/api/server';

export function eventNotFound(): NextResponse {
  return NextResponse.json(
    { message: 'Event not found.' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  );
}

const PAST_TENSE: Record<EventAction, string> = {
  publish: 'published',
  unpublish: 'unpublished',
  cancel: 'cancelled',
};

export function lifecycleRoute(action: EventAction) {
  return async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
  ) {
    const userId = await readSessionUserId(request);
    if (!userId) return unauthorized();

    const { id } = await params;
    const event = findOwnedEvent(id, userId);
    if (!event) return eventNotFound();

    const from = event.status;
    const updated = transitionEvent(event, action);
    if (!updated) {
      return NextResponse.json(
        { message: `A ${from} event cannot be ${PAST_TENSE[action]}.` },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(updated, { headers: { 'Cache-Control': 'no-store' } });
  };
}
