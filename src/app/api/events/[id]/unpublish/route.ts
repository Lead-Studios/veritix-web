import { lifecycleRoute } from '@/lib/api/event-routes';

/**
 * POST /api/events/[id]/unpublish
 *
 * Moves a published event back to draft for the signed-in organizer.
 */
export const POST = lifecycleRoute('unpublish');
