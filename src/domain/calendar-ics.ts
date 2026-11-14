import { escapeText, formatLocal, formatUtc, serialize } from '@/lib/ics/ics-format';
import { buildVTimezone } from '@/lib/ics/vtimezone';

import type { CalendarEventSpec } from './calendar-plan';

/**
 * The iCalendar text for a planned schedule (it-8 D3; RFC 5545). Times carry the account's
 * TZID with a matching VTIMEZONE, so a calendar in any zone shows the intended wall time.
 */

export const CALENDAR_NAME = 'Medify schedule';
const PRODID = '-//Medify//Medication schedule//EN';
const DAY_MS = 24 * 60 * 60 * 1000;
/** How far ahead the VTIMEZONE lists offset changes (D1). */
const VTIMEZONE_YEARS = 3;

export interface IcsInput {
  specs: readonly CalendarEventSpec[];
  timeZone: string;
  now: Date;
  calendarName?: string;
}

/** 15 to "PT15M", 300 to "PT5H", 90 to "PT1H30M". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `PT${h > 0 ? `${h}H` : ''}${m > 0 || h === 0 ? `${m}M` : ''}`;
}

function rrule(spec: CalendarEventSpec): string {
  const interval = spec.intervalDays === 2 ? ';INTERVAL=2' : '';
  const until = spec.untilUtc ? `;UNTIL=${formatUtc(spec.untilUtc)}` : '';
  return `RRULE:FREQ=DAILY${interval}${until}`;
}

function eventLines(spec: CalendarEventSpec, input: IcsInput, stamp: string): string[] {
  const summary = escapeText(spec.summary);
  return [
    'BEGIN:VEVENT',
    `UID:${spec.uid}`,
    `DTSTAMP:${stamp}`,
    `LAST-MODIFIED:${stamp}`,
    // A later file always wins, so a re-import updates the event in place (FR-42).
    `SEQUENCE:${Math.floor(input.now.getTime() / 60_000)}`,
    `DTSTART;TZID=${input.timeZone}:${formatLocal(spec.startDay, spec.startTime)}`,
    `DURATION:${formatDuration(spec.durationMinutes)}`,
    rrule(spec),
    `SUMMARY:${summary}`,
    `DESCRIPTION:${escapeText(spec.description)}`,
    'TRANSP:TRANSPARENT',
    'CLASS:PRIVATE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
  ];
}

export function buildIcs(input: IcsInput): string {
  const stamp = formatUtc(input.now);
  const from = new Date(input.now.getTime() - DAY_MS);
  const to = new Date(input.now.getTime() + VTIMEZONE_YEARS * 365 * DAY_MS);
  return serialize([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(input.calendarName ?? CALENDAR_NAME)}`,
    `X-WR-TIMEZONE:${input.timeZone}`,
    ...buildVTimezone(input.timeZone, from, to),
    ...input.specs.flatMap((spec) => eventLines(spec, input, stamp)),
    'END:VCALENDAR',
  ]);
}
