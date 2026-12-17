import type { VeritixEvent } from '@/types';

function toIcsDate(iso: string): string {
  return iso.replace(/[-:]/g, '').split('.')[0] + 'Z';
}

/** Escapes TEXT values per RFC 5545 section 3.3.11. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Builds an .ics file body for adding an event to a calendar app. */
export function buildIcsFile(event: VeritixEvent, now: Date = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Veritix//Veritix Web//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@veritix`,
    `DTSTAMP:${toIcsDate(now.toISOString())}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(`${event.venue}, ${event.city}`)}`,
    `DTSTART:${toIcsDate(event.startsAt)}`,
    `DTEND:${toIcsDate(event.endsAt)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function googleCalendarUrl(event: VeritixEvent): string {
  const dates = `${toIcsDate(event.startsAt)}/${toIcsDate(event.endsAt)}`;
  const params = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates, location: `${event.venue}, ${event.city}` });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
