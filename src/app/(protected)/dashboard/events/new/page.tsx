'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TierEditor } from '@/components/dashboard/tier-editor';
import { SplitEditor, type SplitRow } from '@/components/dashboard/split-editor';
import { DatePicker } from '@/components/ui/date-picker';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useEventDraft } from '@/hooks/use-event-draft';
import { eventBasicsSchema, eventInputSchema } from '@/lib/event-schema';
import { api, ApiError } from '@/lib/api-client';
import { toast } from 'react-toastify';
import { routes } from '@/lib/routes';
import type { VeritixEvent } from '@/types';

const EMPTY = {
  title: '',
  description: '',
  venue: '',
  city: '',
  startsAt: '',
  endsAt: '',
};

const PLACEHOLDER_TIER = {
  name: 'General admission',
  priceMinor: 0,
  currency: 'USD',
  quantityTotal: 100,
} as const;

interface ApiFieldError {
  field: string;
  message: string;
}

function readFieldErrors(error: unknown): {
  message: string | null;
  fields: Record<string, string>;
} {
  if (!(error instanceof ApiError)) {
    return { message: error instanceof Error ? error.message : null, fields: {} };
  }

  const body = error.body as { message?: unknown; fields?: unknown } | undefined;
  const fields: Record<string, string> = {};

  if (Array.isArray(body?.fields)) {
    for (const entry of body.fields as ApiFieldError[]) {
      if (entry && typeof entry.field === 'string' && !fields[entry.field]) {
        fields[entry.field] = entry.message;
      }
    }
  }

  return {
    message: typeof body?.message === 'string' ? body.message : error.message,
    fields,
  };
}

export default function NewEventPage() {
  const router = useRouter();
  const { draft, setDraft, clearDraft } = useEventDraft<typeof EMPTY>(EMPTY);
  const [tiers, setTiers] = React.useState<Array<{ name: string; priceMinor: number; quantityTotal: number }>>([
    { name: 'General admission', priceMinor: 0, quantityTotal: 100 },
  ]);
  const [splits, setSplits] = React.useState<SplitRow[]>([]);
  const [touched, setTouched] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const values = { ...EMPTY, ...(draft ?? {}) };

  const result = eventBasicsSchema.safeParse(values);
  const errors = React.useMemo(() => {
    const map: Record<string, string> = {};
    if (result.success) return map;
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !map[key]) map[key] = issue.message;
    }
    return map;
  }, [result]);

  const errorFor = (key: string): string | undefined =>
    serverErrors[key] ?? (touched ? errors[key] : undefined);

  const clearServerError = (key: string) => {
    setServerErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const set =
    (key: keyof typeof EMPTY) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setTouched(true);
      clearServerError(key);
      setDraft({ ...values, [key]: event.target.value });
    };

  const mappedSplits = splits
    .filter((s) => s.walletAddress.trim() || s.percentage !== 0)
    .map((s) => ({ recipient: s.walletAddress.trim(), percent: s.percentage }));

  const startsAtError = serverErrors.startsAt ?? (touched ? errors.startsAt : undefined);
  const endsAtError = serverErrors.endsAt ?? (touched ? errors.endsAt : undefined);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    setFormError(null);
    setServerErrors({});

    const payload = {
      ...values,
      tiers: tiers.map((tier) => ({ ...tier, currency: 'USD' })),
      splits: mappedSplits,
    };

    const parsed = eventInputSchema.safeParse(payload);
    if (!parsed.success || submitting) {
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'form');
          if (!fieldErrors[key]) fieldErrors[key] = issue.message;
        }
        setServerErrors(fieldErrors);
      }
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.post<VeritixEvent>('/events', parsed.data);
      clearDraft();
      toast.success('Event created');
      router.push(routes.dashboardEventEdit(created.id));
    } catch (error) {
      const { message, fields } = readFieldErrors(error);
      setServerErrors(fields);
      setFormError(message ?? 'Could not create the event');
      toast.error(message ?? 'Could not create the event');
    } finally {
      setSubmitting(false);
    }
  };

  const fields = [
    { key: 'title' as const, label: 'Title' },
    { key: 'venue' as const, label: 'Venue' },
    { key: 'city' as const, label: 'City' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">New event</h1>
      <form className="space-y-6" noValidate onSubmit={handleSubmit}>
        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Event basics</legend>
          {fields.map((field) => {
            const inputId = `event-${field.key}`;
            const errorId = `${inputId}-error`;
            const error = errorFor(field.key);
            return (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={inputId} required>
                  {field.label}
                </Label>
                <Input
                  id={inputId}
                  value={values[field.key]}
                  onChange={set(field.key)}
                  required
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                />
                {error && (
                  <p id={errorId} className="text-sm text-destructive">
                    {error}
                  </p>
                )}
              </div>
            );
          })}

          <div className="space-y-1.5">
            <Label htmlFor="event-description" required>
              Description
            </Label>
            <Textarea
              id="event-description"
              value={values.description}
              onChange={set('description')}
              required
              aria-invalid={errorFor('description') ? true : undefined}
              aria-describedby={errorFor('description') ? 'event-description-error' : undefined}
            />
            {errorFor('description') && (
              <p id="event-description-error" className="text-sm text-destructive">
                {errorFor('description')}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Schedule</legend>
          <DatePicker
            id="event-starts-at"
            label="Start date"
            value={values.startsAt}
            onChange={(v) => {
              setTouched(true);
              clearServerError('startsAt');
              setDraft({ ...values, startsAt: v });
            }}
          />
          {startsAtError && (
            <p id="event-starts-at-error" className="text-sm text-destructive">
              {startsAtError}
            </p>
          )}
          <DatePicker
            id="event-ends-at"
            label="End date"
            value={values.endsAt}
            onChange={(v) => {
              setTouched(true);
              clearServerError('endsAt');
              setDraft({ ...values, endsAt: v });
            }}
          />
          {endsAtError && (
            <p id="event-ends-at-error" className="text-sm text-destructive">
              {endsAtError}
            </p>
          )}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Ticket tiers</legend>
          <TierEditor tiers={tiers} onChange={setTiers} />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium text-muted-foreground">Revenue splits</legend>
          <SplitEditor rows={splits} onChange={setSplits} />
        </fieldset>

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <Button type="submit" disabled={submitting}>
          {submitting && <Spinner label={null} />}
          {submitting ? 'Creating…' : 'Create event'}
        </Button>
      </form>
    </div>
  );
}
