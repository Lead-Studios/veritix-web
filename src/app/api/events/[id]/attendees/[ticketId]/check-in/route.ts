import { NextResponse, type NextRequest } from 'next/server';
import { forwardToBackend, readSessionUserId, toResponse, unauthorized } from '@/lib/api/server';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; ticketId: string }> },
) {
  const sessionUserId = await readSessionUserId(request);
  if (!sessionUserId) return unauthorized();

  const { id, ticketId } = await params;
  const body = await request.json().catch(() => ({}));

  try {
    const result = await forwardToBackend(
      `/events/${encodeURIComponent(id)}/attendees/${encodeURIComponent(ticketId)}/check-in`,
      {
        method: 'POST',
        body: JSON.stringify({ ...body, checkedInBy: sessionUserId }),
      },
    );
    return NextResponse.json(result);
  } catch (error) {
    return toResponse(error);
  }
}
