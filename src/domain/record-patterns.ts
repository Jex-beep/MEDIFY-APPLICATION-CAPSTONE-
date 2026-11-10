import type { OutcomeCounts, PeriodCell, TrendBucket, TrendPoint } from '@/data/record-types';
import type { DayKey, PeriodOfDay } from '@/data/types';
import { PERIOD_ORDER } from '@/domain/dose-rules';
import { fromDayKey } from '@/lib/dates';

import { bucketStart } from './record-aggregate';
import { addCounts, dueCount, onTimePercent, takenCount, ZERO_COUNTS } from './record-outcome';
import { daysIn, monthOf, shiftDay, type DayRange } from './record-range';

/** Monday first, as in the grid and the sentences. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const TINY_WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

const PERIOD_NAMES: Readonly<Record<PeriodOfDay, { one: string; many: string }>> = {
  morning: { one: 'morning', many: 'mornings' },
  afternoon: { one: 'afternoon', many: 'afternoons' },
  evening: { one: 'evening', many: 'evenings' },
};

/** 0 = Monday ... 6 = Sunday. */
export function weekdayIndex(day: DayKey): number {
  return (fromDayKey(day).getDay() + 6) % 7;
}

export interface GridCell {
  day: DayKey;
  weekday: number;
  period: PeriodOfDay;
  /** On time + late: was it taken at all (D1). */
  taken: number;
  /** On time + late + not confirmed; skipped doses are not due. */
  due: number;
  notConfirmed: number;
  isMarked: boolean;
  isEmpty: boolean;
}

/** 7 days x 3 parts of the day for one week, in day order then morning / afternoon / evening. */
export function gridCells(cells: readonly PeriodCell[], week: DayRange): GridCell[] {
  return daysIn(week).flatMap((day) =>
    PERIOD_ORDER.map((period) => {
      const c = cells.find((x) => x.day === day && x.period === period) ?? ZERO_COUNTS;
      const due = dueCount(c);
      return {
        day,
        weekday: weekdayIndex(day),
        period,
        taken: takenCount(c),
        due,
        notConfirmed: c.notConfirmed,
        isMarked: c.notConfirmed >= 1,
        isEmpty: due === 0,
      };
    }),
  );
}

/** "Thursday morning: 1 of 2 taken, 1 not confirmed". */
export function cellLabel(cell: GridCell): string {
  const name = `${WEEKDAYS[cell.weekday]} ${PERIOD_NAMES[cell.period].one}`;
  if (cell.isEmpty) return `${name}: no doses due`;
  const missing = cell.notConfirmed > 0 ? `, ${cell.notConfirmed} not confirmed` : '';
  return `${name}: ${cell.taken} of ${cell.due} taken${missing}`;
}

/** "a", "a and b", "a, b and c". */
export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const NONE_UNCONFIRMED = 'No doses were left unconfirmed in this period.';

/**
 * The weekday x part-of-day slots with the most not-confirmed doses, grouped by part of day:
 * "Most unconfirmed doses: Saturday and Sunday evenings, and Thursday morning."
 */
export function mostUnconfirmedText(cells: readonly PeriodCell[]): string {
  const totals = new Map<string, number>();
  cells.forEach((c) => {
    const key = `${weekdayIndex(c.day)}|${c.period}`;
    totals.set(key, (totals.get(key) ?? 0) + c.notConfirmed);
  });
  const max = Math.max(0, ...totals.values());
  if (max < 1) return NONE_UNCONFIRMED;
  const top = [...totals.entries()].filter(([, n]) => n === max).map(([k]) => k.split('|'));
  const groups = PERIOD_ORDER.map((period) => ({
    period,
    days: top.filter(([, p]) => p === period).map(([d]) => Number(d)).sort((a, b) => a - b),
  }))
    .filter((g) => g.days.length > 0)
    .sort((a, b) => b.days.length - a.days.length || PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period));
  const phrases = groups.map((g) => {
    const names = PERIOD_NAMES[g.period];
    return `${joinAnd(g.days.map((d) => WEEKDAYS[d]))} ${g.days.length > 1 ? names.many : names.one}`;
  });
  const joined =
    phrases.length === 1 ? phrases[0] : `${phrases.slice(0, -1).join(', ')}, and ${phrases[phrases.length - 1]}`;
  return `Most unconfirmed doses: ${joined}.`;
}

export type TrendDirection = 'rising' | 'falling' | 'steady' | 'notEnough';

/** A difference of at least this many points is a trend. */
const TREND_POINTS = 5;

/** Needs two buckets with doses due; last minus first decides. */
export function trendDirection(points: readonly OutcomeCounts[]): TrendDirection {
  const values = points.map(onTimePercent).filter((p): p is number => p !== null);
  if (values.length < 2) return 'notEnough';
  const change = values[values.length - 1] - values[0];
  if (change >= TREND_POINTS) return 'rising';
  if (change <= -TREND_POINTS) return 'falling';
  return 'steady';
}

/** Every bucket start from the range start through its end, with zeros where nothing was decided. */
export function fillBuckets(points: readonly TrendPoint[], range: DayRange, bucket: TrendBucket): TrendPoint[] {
  const starts: DayKey[] = [];
  const step = (d: DayKey) => (bucket === 'week' ? shiftDay(d, 7) : shiftDay(monthOf(d).to, 1));
  for (let s = bucketStart(range.from, bucket); s <= range.to; s = step(s)) starts.push(s);
  return starts.map((start) => {
    const found = points.filter((p) => p.start === start);
    return { start, ...found.reduce<OutcomeCounts>((acc, p) => addCounts(acc, p), ZERO_COUNTS) };
  });
}
