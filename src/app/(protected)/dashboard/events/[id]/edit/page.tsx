import * as React from 'react';
import { useParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TierEditor } from '@/components/dashboard/tier-editor';
import { SplitEditor, type SplitRow } from '@/components/dashboard/split-editor';
import { DatePicker } from '@/components/ui/date-picker';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { LoadingState } from '@/components/feedback/loading-state';
import { ErrorState } from '@/components/feedback/error-state';
import Breadcrumbs from '@/components/layout/breadcrumbs';
import { eventInputSchema } from '@/lib/event-schema';
import { api, ApiError } from '@/lib/api-client';
import type { VeritixEvent } from '@/types';
import { toast } from 'react-toastify';

interface EventFormState {
  title: string;
  description: string;
  venue: string;
  city: string;
  startsAt: string;
  endsAt: string;
  tiers: Array<{ name: string; priceMinor: number; currency: string; quantityTotal: number }>;
  splits: SplitRow[];
}

function toFormState(event: VeritixEvent): EventFormState {
  return {
    title: event.title,
    description: event.description,
    venue: event.venue,
    city: event.city,
    startsAt: event.startsAt.slice(0, 10),
    endsAt: event.endsAt.slice(0, 10),
    tiers: event.tiers.map((tier) => ({
      name: tier.name,
      priceMinor: tier.priceMinor,
      currency: tier.currency,
      quantityTotal: tier.quantityTotal,
    })),
    splits: (event.splits ?? []).map((split) => ({
      walletAddress: split.recipient,
      percentage: split.percent,
    })),
  };
}

function readFieldErrors(error: unknown): { message: string | null; fields: Record<string, string> } {
  if (!(error instanceof ApiError)) {
    return { message: error instanceof Error ? error.message : null, fields: {} };
  }
  const body = error.body as { message?: unknown; fields?: unknown } | undefined;
  const fields: Record<string, string> = {};
  if (Array.isArray(body?.fields)) {
    for (const entry of body.fields as Array<{ field?: string; message?: string }>) {
      if (entry?.field && entry.message && !fields[entry.field]) {
        fields[entry.field] = entry.message;
      }
    }
  }
  return { message: typeof body?.message === 'string' ? body.message : error.message, fields };
}

export default function EditEventPage() {
  const { id } = useParams<{ id: string }>();
  const [event, setEvent] = React.useState<VeritixEvent | null>(null);
  const [form, setForm] = React.useState<EventFormState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<Record<string, string>>({});

  const loadEvent = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<VeritixEvent>(/events/);
      setEvent(data);
      setForm(toFormState(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the event.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  if (loading) return <LoadingState label={Loading event …} />;
  if (error || !form || !event) {
    return (
      <ErrorState
        title="Could not load this event"
        description={error ?? 'The event could not be found.'}
        onRetry={() => void loadEvent()}
      />
    );
  }

  const set = (key: keyof EventFormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setTouched(true);
    setServerErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setForm({ ...form, [key]: e.target.value });
  };

  const payload = {
    title: form.title,
    description: form.description,
    venue: form.venue,
    city: form.city,
    startsAt: form.startsAt,
    endsAt: form.endsAt,
    tiers: form.tiers,
    splits: form.splits
      .filter((split) => split.walletAddress.trim() || split.percentage !== 0)
      .map((split) => ({ recipient: split.walletAddress.trim(), percent: split.percentage })),
  };

  const result = eventInputSchema.safeParse(payload);
  const localErrors: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!localErrors[key]) localErrors[key] = issue.message;
    }
  }
  const errorFor = (key: string) => serverErrors[key] ?? (touched ? localErrors[key] : undefined);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    setServerErrors({});
    if (!result.success || submitting) return;
    setSubmitting(true);
    try {
      const updated = await api.patch<VeritixEvent>(/events/, payload);
      setEvent(updated);
      setForm(toFormState(updated));
      toast.success('Event updated');
    } catch (err) {
      const { message, fields } = readFieldErrors(err);
      setServerErrors(fields);
      toast.error(message ?? 'Could not update the event');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs />
      <h1 className="text-2xl font-semibold">Edit {event.title}</h1>

      <form className="space-y-6" noValidate onSubmit={handleSubmit}>
        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Event basics</legend>
          {([
            ['title', 'Title'],
            ['venue', 'Venue'],
            ['city', 'City'],
          ] as const).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={event-} required>{label}</Label>
              <Input id={event-} value={form[key]} onChange={set(key)} required aria-invalid={errorFor(key) ? true : undefined} aria-describedby={errorFor(key) ? event--error : undefined} />
              {errorFor(key) && <p id={event--error} className="text-sm text-destructive">{errorFor(key)}</p>}
            </div>
          ))}

          <div className="space-y-1.5">
            <Label htmlFor="event-description" required>Description</Label>
            <Textarea id="event-description" value={form.description} onChange={set('description')} required aria-invalid={errorFor('description') ? true : undefined} aria-describedby={errorFor('description') ? 'event-description-error' : undefined} />
            {errorFor('description') && <p id="event-description-error" className="text-sm text-destructive">{errorFor('description')}</p>}
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Schedule</legend>
          <DatePicker id="event-starts-at" label="Start date" value={form.startsAt} onChange={(v) => { setTouched(true); setForm({ ...form, startsAt: v }); }} />
          {errorFor('startsAt') && <p className="text-sm text-destructive">{errorFor('startsAt')}</p>}
          <DatePicker id="event-ends-at" label="End date" value={form.endsAt} onChange={(v) => { setTouched(true); setForm({ ...form, endsAt: v }); }} />
          {errorFor('endsAt') && <p className="text-sm text-destructive">{errorFor('endsAt')}</p>}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Ticket tiers</legend>
          <TierEditor tiers={form.tiers} onChange={(tiers) => { setTouched(true); setForm({ ...form, tiers: tiers.map((tier) => ({ ...tier, currency: form.tiers[0]?.currency ?? 'USD' })) }); }} />
          {errorFor('tiers') && <p className="text-sm text-destructive">{errorFor('tiers')}</p>}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Revenue splits</legend>
          <SplitEditor rows={form.splits} onChange={(splits) => { setTouched(true); setForm({ ...form, splits }); }} />
          {errorFor('splits') && <p className="text-sm text-destructive">{errorFor('splits')}</p>}
        </fieldset>

        <Button type="submit" disabled={submitting}>
          {submitting && <Spinner label={null} />}
          {submitting ? 'Saving…' : 'Save changes'}
        </Button>
      </form>
    </div>
  );
}
