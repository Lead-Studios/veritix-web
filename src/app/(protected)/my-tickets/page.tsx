'use client';

import * as React from 'react';
import Link from 'next/link';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { Ticket, TicketStatus } from '@/types';

/** `/api/tickets` adds the event's title and dates to each ticket. */
type TicketRow = Ticket & {
  eventTitle?: string;
  eventStartsAt?: string;
  eventEndsAt?: string;
};

const STATUS_VARIANT: Record<
  TicketStatus,
  'success' | 'secondary' | 'warning' | 'outline'
> = {
  valid: 'success',
  used: 'secondary',
  refunded: 'warning',
  transferred: 'outline',
};

export default function MyTicketsPage() {
  const [tickets, setTickets] = React.useState<TicketRow[] | null>(null);
  const [error, setError] = React.useState(false);
  // Captured once on mount: Date.now() must not be called during render.
  const [now] = React.useState(() => Date.now());
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/tickets')
      .then((response) => {
        if (response.status === 401) {
          window.location.assign(
            `${routes.login}?next=${encodeURIComponent(routes.myTickets)}`,
          );
          return new Promise<never>(() => {});
        }
        return response.ok ? response.json() : Promise.reject(response.status);
      })
      .then((data: Ticket[]) => {
        if (!cancelled) setTickets(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">My tickets</h1>
        <ErrorState
          title="We could not load your tickets"
          description="Try again in a moment."
          onRetry={() => {
            setError(false);
            setTickets(null);
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }

  if (!tickets) return <LoadingState label="Loading your tickets" />;

  if (tickets.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">My tickets</h1>
        <EmptyState
          title="No tickets yet"
          description="Once you buy a ticket, it will show up here."
          action={
            /* `Link` rather than an <a>: a plain anchor triggers a full page
               load and throws away the client-side navigation the rest of the
               app relies on. */
            <Button asChild>
              <Link href={routes.events}>Browse events</Link>
            </Button>
          }
        />
      </div>
    );
  }

  // Split on when the event ends; a ticket with no known event stays upcoming.
  const endsAt = (ticket: TicketRow) =>
    ticket.eventEndsAt ? new Date(ticket.eventEndsAt).getTime() : Infinity;
  const upcoming = tickets.filter((ticket) => endsAt(ticket) >= now);
  const past = tickets.filter((ticket) => endsAt(ticket) < now);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">My tickets</h1>

      {/* The two sections previously had headings but no content, and the page
          had no <h1>, so the outline began at level 2. */}
      {(
        [
          ['Upcoming', upcoming],
          ['Past', past],
        ] as const
      ).map(([label, group]) => (
        <section
          key={label}
          className="space-y-3"
          aria-labelledby={`tickets-${label.toLowerCase()}`}
        >
          <h2 id={`tickets-${label.toLowerCase()}`} className="text-lg font-medium">
            {label} ({group.length})
          </h2>
          {group.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No {label.toLowerCase()} tickets to show.
            </p>
          ) : (
            <ul className="space-y-2">
              {group.map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    href={routes.myTicket(ticket.id)}
                    className="flex items-center justify-between rounded-md border border-border p-4 transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {/* `/api/tickets` returns a bare `Ticket[]` with no event
                        title or tier name, and this page does not invent a
                        backend contract to fill them in. The reference and
                        issue date are what the response actually supports. */}
                    <span className="min-w-0 space-y-0.5">
                      <span className="block truncate font-medium">
                        {ticket.eventTitle ?? ticket.id}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {ticket.eventStartsAt
                          ? formatDate(ticket.eventStartsAt)
                          : `Issued ${formatDate(ticket.issuedAt)}`}
                      </span>
                    </span>
                    <Badge variant={STATUS_VARIANT[ticket.status]}>{ticket.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
