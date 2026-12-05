// Linked "From" and "To" days (it-19 D7, F7): "To" is never before "From". Pure.

import type { DayKey } from '@/data/types';
import { addDays, fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';
import { formatLongDate } from '@/lib/format';

import type { DayRange } from './record-range';

/** Allowed days, in days from today. */
export interface DayOffsets {
  minDays: number;
  maxDays: number;
}

/** Records: up to a year back, never after today (FR-41). */
export const RECORD_DAY_BOUNDS: DayOffsets = { minDays: -366, maxDays: 0 };
/** Every other date field (medicine start, taper start). */
export const DEFAULT_DAY_BOUNDS: DayOffsets = { minDays: -90, maxDays: 365 };

/** The first and last day allowed, inclusive. */
export interface DayBounds {
  min: DayKey;
  max: DayKey;
}

export interface RangeEdit {
  range: DayRange;
  /** Said to screen readers when the other end had to move. */
  announcement: string | null;
}

export function boundsAround(today: DayKey, { minDays, maxDays }: DayOffsets): DayBounds {
  const date = fromDayKey(today);
  return { min: toDayKey(addDays(date, minDays)), max: toDayKey(addDays(date, maxDays)) };
}

/** The day, moved inside the bounds; null when it is not a real day. */
export function clampDay(day: string, bounds: DayBounds): DayKey | null {
  if (!isValidDayKey(day)) return null;
  if (day < bounds.min) return bounds.min;
  if (day > bounds.max) return bounds.max;
  return day;
}

/** A new "From". A "From" after "To" takes "To" with it (and says so). */
export function setFrom(range: DayRange, day: string, bounds: DayBounds): RangeEdit {
  const from = clampDay(day, bounds);
  if (!from) return { range, announcement: null };
  if (from <= range.to) return { range: { from, to: range.to }, announcement: null };
  return { range: { from, to: from }, announcement: `To moved to ${formatLongDate(fromDayKey(from))}` };
}

/** A new "To", never before "From" (the picker stops it too). */
export function setTo(range: DayRange, day: string, bounds: DayBounds): RangeEdit {
  const to = clampDay(day, bounds);
  if (!to) return { range, announcement: null };
  return { range: { from: range.from, to: to < range.from ? range.from : to }, announcement: null };
}
