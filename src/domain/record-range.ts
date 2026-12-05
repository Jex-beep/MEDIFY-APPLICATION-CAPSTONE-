import type { DayKey } from '@/data/types';
import { addDays, daysBetween, fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';

/** An inclusive range of owner-local days (D4). Pure: DayKey strings in, DayKey strings out. */
export interface DayRange {
  from: DayKey;
  to: DayKey;
}

export type RangeKind = 'week' | 'month' | 'custom';

/** The longest range, inclusive (FR-41). */
export const MAX_RANGE_DAYS = 366;

export const RANGE_ERRORS = {
  order: 'Choose a start date on or before the end date.',
  tooLong: 'Choose a range of up to one year.',
  future: 'Choose an end date on or before today.',
} as const;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'] as const;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DASH = '–';

function shift(day: DayKey, days: number): DayKey {
  return toDayKey(addDays(fromDayKey(day), days));
}

/** Monday to Sunday containing `day` (157: 14-20 Sep 2026). */
export function weekOf(day: DayKey): DayRange {
  const date = fromDayKey(day);
  const sinceMonday = (date.getDay() + 6) % 7;
  const from = shift(day, -sinceMonday);
  return { from, to: shift(from, 6) };
}

export function monthOf(day: DayKey): DayRange {
  const d = fromDayKey(day);
  return {
    from: toDayKey(new Date(d.getFullYear(), d.getMonth(), 1)),
    to: toDayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  };
}

export function previousWeek(week: DayRange): DayRange {
  return weekOf(shift(week.from, -7));
}

export function nextWeek(week: DayRange): DayRange {
  return weekOf(shift(week.from, 7));
}

export function previousMonth(month: DayRange): DayRange {
  return monthOf(shift(month.from, -1));
}

/** The last Monday-Sunday week that has fully ended (today's week never has). */
export function lastCompleteWeek(today: DayKey): DayRange {
  return previousWeek(weekOf(today));
}

/** Days in the range, inclusive. */
export function spanDays(range: DayRange): number {
  return daysBetween(fromDayKey(range.from), fromDayKey(range.to)) + 1;
}

export function daysIn(range: DayRange): DayKey[] {
  return Array.from({ length: Math.max(0, spanDays(range)) }, (_, i) => shift(range.from, i));
}

export function containsDay(range: DayRange, day: DayKey): boolean {
  return day >= range.from && day <= range.to;
}

export function kindOfRange(range: DayRange): RangeKind {
  const week = weekOf(range.from);
  if (week.from === range.from && week.to === range.to) return 'week';
  const month = monthOf(range.from);
  if (month.from === range.from && month.to === range.to) return 'month';
  return 'custom';
}

function parts(day: DayKey) {
  const d = fromDayKey(day);
  return { d: d.getDate(), m: d.getMonth(), y: d.getFullYear() };
}

/** "14 – 20 September 2026", "28 September – 4 October 2026", "September 2026", ... */
export function rangeLabel(range: DayRange): string {
  const a = parts(range.from);
  const b = parts(range.to);
  if (kindOfRange(range) === 'month') return `${MONTHS[a.m]} ${a.y}`;
  if (range.from === range.to) return `${a.d} ${MONTHS[a.m]} ${a.y}`;
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m]} ${a.y} ${DASH} ${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m]} ${DASH} ${b.d} ${MONTHS[b.m]} ${b.y}`;
  return `${a.d} ${DASH} ${b.d} ${MONTHS[a.m]} ${a.y}`;
}

/** "14 – 20 Sep" (or "14 – 20 Sep 2026" with the year), "28 Sep – 4 Oct", "28 Dec 2026 – 3 Jan 2027". */
export function shortRangeLabel(range: DayRange, withYear = false): string {
  const a = parts(range.from);
  const b = parts(range.to);
  const year = withYear ? ` ${b.y}` : '';
  if (a.y !== b.y) return `${a.d} ${SHORT_MONTHS[a.m]} ${a.y} ${DASH} ${b.d} ${SHORT_MONTHS[b.m]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${SHORT_MONTHS[a.m]} ${DASH} ${b.d} ${SHORT_MONTHS[b.m]}${year}`;
  if (range.from === range.to) return `${a.d} ${SHORT_MONTHS[a.m]}${year}`;
  return `${a.d} ${DASH} ${b.d} ${SHORT_MONTHS[a.m]}${year}`;
}

/** "Aug 2026": a month in three letters, for phone-width headings (it-19 D10). */
export function shortMonthLabel(range: DayRange): string {
  const a = parts(range.from);
  return `${SHORT_MONTHS[a.m]} ${a.y}`;
}

/** "14-20-Sep-2026", "28-Sep-4-Oct-2026", "28-Dec-2026-3-Jan-2027", "14-Sep-2026"; ASCII only. */
export function rangeFileSegment(range: DayRange): string {
  const a = parts(range.from);
  const b = parts(range.to);
  if (a.y !== b.y) return `${a.d}-${SHORT_MONTHS[a.m]}-${a.y}-${b.d}-${SHORT_MONTHS[b.m]}-${b.y}`;
  if (a.m !== b.m) return `${a.d}-${SHORT_MONTHS[a.m]}-${b.d}-${SHORT_MONTHS[b.m]}-${b.y}`;
  if (a.d !== b.d) return `${a.d}-${b.d}-${SHORT_MONTHS[a.m]}-${b.y}`;
  return `${a.d}-${SHORT_MONTHS[a.m]}-${b.y}`;
}

export type RangeCheck = { ok: true } | { ok: false; error: string };

/** Up to one year, start on or before the end, end on or before the owner's today (FR-41). */
export function validateRange(range: DayRange, today: DayKey): RangeCheck {
  if (!isValidDayKey(range.from) || !isValidDayKey(range.to) || range.from > range.to) {
    return { ok: false, error: RANGE_ERRORS.order };
  }
  if (range.to > today) return { ok: false, error: RANGE_ERRORS.future };
  if (spanDays(range) > MAX_RANGE_DAYS) return { ok: false, error: RANGE_ERRORS.tooLong };
  return { ok: true };
}

const DEFAULT_PICKS = 12;

/** This week and the weeks before it, newest first, not before the week of `earliest`. */
export function recentWeeks(today: DayKey, earliest: DayKey | null, n = DEFAULT_PICKS): DayRange[] {
  const floor = weekOf(earliest ?? today).from;
  const weeks: DayRange[] = [];
  for (let w = weekOf(today); weeks.length < n && w.from >= floor; w = previousWeek(w)) {
    weeks.push(w);
  }
  return weeks;
}

/** This month and the months before it, newest first, not before the month of `earliest`. */
export function recentMonths(today: DayKey, earliest: DayKey | null, n = DEFAULT_PICKS): DayRange[] {
  const floor = monthOf(earliest ?? today).from;
  const months: DayRange[] = [];
  for (let m = monthOf(today); months.length < n && m.from >= floor; m = previousMonth(m)) {
    months.push(m);
  }
  return months;
}

/** ", so far" applies while the range contains the owner's today. */
export function isSoFar(range: DayRange, today: DayKey): boolean {
  return containsDay(range, today);
}

export function shiftDay(day: DayKey, days: number): DayKey {
  return shift(day, days);
}
