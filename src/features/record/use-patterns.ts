import type { TrendBucket } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { monthOf, previousMonth, shiftDay, weekOf, type DayRange } from '@/domain/record-range';

import { useRecordRead } from './use-record-read';

export type TrendChoice = 'weeks8' | 'months3' | 'months6' | 'months12';

export const TREND_OPTIONS: readonly { value: TrendChoice; label: string }[] = [
  { value: 'weeks8', label: 'Last 8 weeks' },
  { value: 'months3', label: 'Last 3 months' },
  { value: 'months6', label: 'Last 6 months' },
  { value: 'months12', label: 'Last 12 months' },
];

const MONTHS: Readonly<Record<Exclude<TrendChoice, 'weeks8'>, number>> = { months3: 3, months6: 6, months12: 12 };
const WEEKS_BACK = 7;
/** A range may cover at most 366 days, so twelve months can start part-way through the first one. */
const MAX_BACK_DAYS = 365;

/** The dates and bucket for a trend choice, ending on the owner's today. */
export function trendRange(choice: TrendChoice, today: string): DayRange & { bucket: TrendBucket } {
  if (choice === 'weeks8') return { from: shiftDay(weekOf(today).from, -7 * WEEKS_BACK), to: today, bucket: 'week' };
  let month = monthOf(today);
  for (let i = 1; i < MONTHS[choice]; i += 1) month = previousMonth(month);
  const floor = shiftDay(today, -MAX_BACK_DAYS);
  return { from: month.from < floor ? floor : month.from, to: today, bucket: 'month' };
}

const SELF = { kind: 'self' } as const;

/** One week's summary for the grid, and the trend for the chosen range. Owner only. */
export function usePatterns(repo: RecordRepository, week: DayRange, choice: TrendChoice, today: string) {
  const trend = trendRange(choice, today);
  const grid = useRecordRead(repo, `grid|${week.from}`, () => repo.summary(SELF, week.from, week.to));
  const series = useRecordRead(repo, `trend|${trend.from}|${trend.bucket}`, () =>
    repo.trend(trend.from, trend.to, trend.bucket),
  );
  return { grid, series, trend };
}
