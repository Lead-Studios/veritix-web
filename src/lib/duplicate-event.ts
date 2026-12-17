import type { VeritixEvent } from '@/types';

function shiftDateForward(value: string, minStart: Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date >= minStart) return value;
  return minStart.toISOString();
}

function computeDuplicateDates(source: VeritixEvent): { startsAt: string; endsAt: string } {
  const start = new Date(source.startsAt);
  const end = new Date(source.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { startsAt: '', endsAt: '' };
  }

  const minStart = new Date();
  minStart.setDate(minStart.getDate() + 7);
  if (start >= minStart) {
    return { startsAt: source.startsAt, endsAt: source.endsAt };
  }

  const duration = Math.max(end.getTime() - start.getTime(), 0);
  const nextStart = minStart;
  const nextEnd = new Date(nextStart.getTime() + duration);
  return { startsAt: nextStart.toISOString(), endsAt: nextEnd.toISOString() };
}

/**
 * Builds a draft copy of an event: same details, tiers, splits, and images,
 * with dates shifted forward when the source dates are in the past.
 */
export function duplicateEvent(source: VeritixEvent): Omit<VeritixEvent, 'id' | 'slug'> {
  const { startsAt, endsAt } = computeDuplicateDates(source);

  return {
    title: `${source.title} (copy)`,
    description: source.description,
    coverImageUrl: source.coverImageUrl,
    images: source.images ? [...source.images] : undefined,
    venue: source.venue,
    address: source.address,
    city: source.city,
    startsAt,
    endsAt,
    status: 'draft',
    organizer: source.organizer,
    tiers: source.tiers.map((tier) => ({ ...tier, quantitySold: 0 })),
    splits: source.splits ? source.splits.map((split) => ({ ...split })) : [],
  };
}
