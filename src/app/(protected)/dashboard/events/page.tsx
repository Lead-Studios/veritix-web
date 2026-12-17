'use client';

import * as React from 'react';
import Link from 'next/link';
import { PublishToggle } from '@/components/dashboard/publish-toggle';
import { CancelEventDialog } from '@/components/dashboard/cancel-event-dialog';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { toast } from 'react-toastify';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { api } from '@/lib/api-client';
import { duplicateEvent } from '@/lib/duplicate-event';
import { routes } from '@/lib/routes';
import type { Paginated, VeritixEvent } from '@/types';

const EVENTS_KEY = '/events?mine=1';

export default function OrganizerEventsPage() {
  const router = useRouter();
  const { data, error, isLoading, mutate } = useSWR<Paginated<VeritixEvent>>(EVENTS_KEY);
  const [duplicatingId, setDuplicatingId] = React.useState<string | null>(null);
  const [workingId, setWorkingId] = React.useState<string | null>(null);

  const events = data?.items ?? [];

  const handleDuplicate = async (event: VeritixEvent) => {
    if (duplicatingId) return;
    setDuplicatingId(event.id);
    try {
      const draft = duplicateEvent(event);
      const created = await api.post<VeritixEvent>('/events', draft);
      toast.success(`Duplicated "${event.title}"`);
      router.push(routes.dashboardEventEdit(created.id));
    } catch (duplicateError) {
      toast.error(
        duplicateError instanceof Error ? duplicateError.message : 'Could not duplicate the event',
      );
    } finally {
      setDuplicatingId(null);
    }
  };

  const runAction = async (event: VeritixEvent, action: 'publish' | 'unpublish' | 'cancel') => {
    if (workingId) return;
    setWorkingId(event.id);
    try {
      await api.post(`/events/${encodeURIComponent(event.id)}/${action}`);
      await mutate();
      const label = action === 'publish' ? 'Published' : action === 'unpublish' ? 'Unpublished' : 'Cancelled';
      toast.success(`${label} "${event.title}"`);
    } catch (actionError) {
      toast.error(actionError instanceof Error ? actionError.message : `Could not ${action} event`);
      throw actionError;
    } finally {
      setWorkingId(null);
    }
  };

  const heading = <h1 className="text-2xl font-semibold">Events</h1>;

  if (error) {
    return (
      <div className="space-y-6">
        {heading}
        <ErrorState
          title="We could not load your events"
          description="Your events are unavailable right now. Try again in a moment."
          onRetry={() => mutate()}
        />
      </div>
    );
  }

  if (isLoading && !data) {
    return (
      <div className="space-y-6">
        {heading}
        <p role="status" className="sr-only">Loading your events</p>
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-12" />
          ))}
        </div>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="space-y-6">
        {heading}
        <EmptyState
          title="No events yet"
          description="Published and draft events you create will be listed here."
          action={
            <Button asChild size="sm">
              <Link href={routes.dashboardEventNew}>Create an event</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {heading}
      <Table>
        <TableCaption className="sr-only">Your events</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={event.id}>
              <TableCell data-label="Event">
                <Link href={routes.dashboardEventEdit(event.id)} className="font-medium underline-offset-4 hover:underline">
                  {event.title}
                </Link>
              </TableCell>
              <TableCell data-label="Status">
                <Badge>{event.status}</Badge>
              </TableCell>
              <TableCell data-label="Actions">
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={routes.dashboardEventEdit(event.id)}>Edit</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={routes.dashboardEventAttendees(event.id)}>Attendees</Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDuplicate(event)}
                    disabled={duplicatingId !== null || workingId !== null}
                    aria-label={`Duplicate ${event.title}`}
                  >
                    {duplicatingId === event.id ? 'Duplicating…' : 'Duplicate'}
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link href={routes.event(event.slug)}>View</Link>
                  </Button>
                  <PublishToggle
                    status={event.status}
                    tierCount={event.tiers.length}
                    disabled={workingId === event.id}
                    onPublish={() => void runAction(event, 'publish')}
                    onUnpublish={() => void runAction(event, 'unpublish')}
                  />
                  {(event.status === 'draft' || event.status === 'published') && (
                    <CancelEventDialog
                      eventTitle={event.title}
                      ticketCount={event.tiers.reduce((sum, t) => sum + t.quantitySold, 0)}
                      refundValueMinor={0}
                      currency={event.tiers[0]?.currency ?? 'USD'}
                      disabled={workingId === event.id}
                      onConfirm={() => runAction(event, 'cancel')}
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
