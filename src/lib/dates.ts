// Calendar-day helpers for local dates. Day keys are "yyyy-mm-dd" in local time.
// `Intl` is avoided on purpose (see format.ts).

import { toDayKey } from './format';

export { toDayKey };

const DAY_MS = 24 * 60 * 60 * 1000;
const NOON = 12;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar day written as "yyyy-mm-dd" ("2026-02-30" is rejected). */
export function isValidDayKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DAY_KEY.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Local midnight of a day key. Throws on an invalid key. */
export function fromDayKey(key: string): Date {
  if (!isValidDayKey(key)) throw new Error(`Expected a day as yyyy-mm-dd, got "${key}"`);
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Local midnight `days` calendar days after `day` (negative goes back). */
export function addDays(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

/** Whole calendar days from `a` to `b` (negative when `b` is earlier). DST-safe. */
export function daysBetween(a: Date, b: Date): number {
  const noonA = new Date(a.getFullYear(), a.getMonth(), a.getDate(), NOON);
  const noonB = new Date(b.getFullYear(), b.getMonth(), b.getDate(), NOON);
  return Math.round((noonB.getTime() - noonA.getTime()) / DAY_MS);
}

/** "1 Oct 2026" */
export function formatShortDate(d: Date): string {
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "1 Oct" */
export function formatDayMonth(d: Date): string {
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

/** "Wednesday, 1 October" */
export function formatWeekdayDayMonth(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
