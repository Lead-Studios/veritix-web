import { NextResponse, type NextRequest } from 'next/server';
import {
  forwardToBackend,
  readSessionUserId,
  toResponse,
  unauthorized,
} from '@/lib/api/server';
import { findEventById } from '@/lib/events';
import type { Ticket } from '@/types';

/** Lists tickets belonging to the session user only. */
export async function GET(request: NextRequest) {
  const sessionUserId = await readSessionUserId(request);
  if (!sessionUserId) return unauthorized();

  const query = new URLSearchParams({ ownerId: sessionUserId });

  try {
    const tickets = await forwardToBackend<Ticket[]>(`/tickets?${query}`);
    const rows = (Array.isArray(tickets) ? tickets : []).map((ticket) => {
      const event = findEventById(ticket.eventId);
      return {
        ...ticket,
        eventTitle: event?.title,
        eventStartsAt: event?.startsAt,
        eventEndsAt: event?.endsAt,
      };
    });
    return NextResponse.json(rows);
  } catch (error) {
    return toResponse(error);
  }
}
