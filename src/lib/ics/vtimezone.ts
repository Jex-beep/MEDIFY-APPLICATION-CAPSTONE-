import { formatLocal } from './ics-format';
import { offsetMinutesAt, zonedParts } from './zoned-time';

/**
 * A VTIMEZONE for `timeZone` (it-8 D1, RFC 5545 §3.6.5), built from Intl by scanning the
 * offset day by day between `from` and `to`, then finding each change to the minute. Each
 * transition's DTSTART is its wall time in the offset before it, as §3.6.5 requires.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const pad = (n: number) => String(n).padStart(2, '0');

/** 480 to "+0800", -300 to "-0500". */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}

interface Transition {
  at: number;
  before: number;
  after: number;
}

/** The first minute in (lo, hi] whose offset differs from `before`. */
function findChange(lo: number, hi: number, before: number, timeZone: string): number {
  let low = lo;
  let high = hi;
  while (high - low > MINUTE_MS) {
    const mid = low + Math.floor((high - low) / 2 / MINUTE_MS) * MINUTE_MS;
    if (offsetMinutesAt(new Date(mid), timeZone) === before) low = mid;
    else high = mid;
  }
  return high;
}

function transitionsBetween(from: Date, to: Date, timeZone: string): Transition[] {
  const found: Transition[] = [];
  let at = Math.floor(from.getTime() / MINUTE_MS) * MINUTE_MS;
  let offset = offsetMinutesAt(new Date(at), timeZone);
  while (at < to.getTime()) {
    const next = Math.min(at + DAY_MS, to.getTime());
    const nextOffset = offsetMinutesAt(new Date(next), timeZone);
    if (nextOffset !== offset) {
      const change = findChange(at, next, offset, timeZone);
      found.push({ at: change, before: offset, after: offsetMinutesAt(new Date(change), timeZone) });
    }
    at = next;
    offset = nextOffset;
  }
  return found;
}

function block(kind: 'STANDARD' | 'DAYLIGHT', dtstart: string, before: number, after: number): string[] {
  return [
    `BEGIN:${kind}`,
    `DTSTART:${dtstart}`,
    `TZOFFSETFROM:${formatOffset(before)}`,
    `TZOFFSETTO:${formatOffset(after)}`,
    `END:${kind}`,
  ];
}

/** Wall time of `instant` in a fixed `offset`, as a local DATE-TIME. */
function wallAt(instant: number, offset: number): string {
  const d = new Date(instant + offset * MINUTE_MS);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return formatLocal(day, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`);
}

export function buildVTimezone(timeZone: string, from: Date, to: Date): string[] {
  const initial = offsetMinutesAt(from, timeZone);
  const transitions = transitionsBetween(from, to, timeZone);
  const head = ['BEGIN:VTIMEZONE', `TZID:${timeZone}`];
  if (transitions.length === 0) {
    return [...head, ...block('STANDARD', '19700101T000000', initial, initial), 'END:VTIMEZONE'];
  }
  const openingKind = transitions[0].after < transitions[0].before ? 'DAYLIGHT' : 'STANDARD';
  const opening = block(openingKind, formatLocal(zonedParts(from, timeZone).dayKey, '00:00'), initial, initial);
  const changes = transitions.flatMap((t) =>
    block(t.after > t.before ? 'DAYLIGHT' : 'STANDARD', wallAt(t.at, t.before), t.before, t.after),
  );
  return [...head, ...opening, ...changes, 'END:VTIMEZONE'];
}
