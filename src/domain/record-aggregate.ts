import type {
  DoseHistoryRow,
  HistoryOutcome,
  HistoryPage,
  HistoryQuery,
  HistoryRow,
  MedicineCounts,
  OutcomeCounts,
  PeriodCell,
  RecordSummary,
  TrendBucket,
  TrendSeries,
} from '@/data/record-types';
import type { DayKey } from '@/data/types';
import { PERIOD_ORDER } from '@/domain/dose-rules';

import { countOutcomes, isDoseRow } from './record-outcome';
import { containsDay, monthOf, weekOf, type DayRange } from './record-range';

/**
 * The server's aggregation, in TypeScript, for the mock backend (D5). The same rules as
 * record_summary / record_history / record_trend, so both backends answer alike.
 */

const STATUS_ORDER: readonly HistoryOutcome[] = ['notConfirmed', 'late', 'skipped', 'onTime', 'asNeeded'];

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  return items.reduce((map, item) => {
    const k = key(item);
    return new Map(map).set(k, [...(map.get(k) ?? []), item]);
  }, new Map<string, T[]>());
}

function counts(rows: readonly DoseHistoryRow[]): OutcomeCounts {
  return countOutcomes(rows.map((r) => r.outcome));
}

const byName = (a: { name: string; medicationId: string }, b: { name: string; medicationId: string }) =>
  a.name.localeCompare(b.name) || a.medicationId.localeCompare(b.medicationId);

/**
 * Totals, per medicine (by name) and per day and part of day, over rows already in range.
 * As-needed intakes are never counted (it-9 D6), whatever the caller passes.
 */
export function summarize(
  rows: readonly HistoryRow[],
  range: DayRange,
  generatedLocal: string,
  dosageOf: (medicationId: string) => string | undefined = () => undefined,
): RecordSummary {
  const inRange = rows.filter(isDoseRow).filter((r) => containsDay(range, r.day));
  const byMedicine: MedicineCounts[] = [...groupBy(inRange, (r) => r.medicationId).values()]
    .map((group) => ({
      medicationId: group[0].medicationId,
      name: group[0].medicationName,
      dosage: dosageOf(group[0].medicationId) ?? group[0].dosage,
      ...counts(group),
    }))
    .sort(byName);
  const cells: PeriodCell[] = [...groupBy(inRange, (r) => `${r.day}|${r.period}`).values()]
    .map((group) => ({ day: group[0].day, period: group[0].period, ...counts(group) }))
    .sort((a, b) => a.day.localeCompare(b.day) || PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period));
  return { from: range.from, to: range.to, generatedLocal, totals: counts(inRange), byMedicine, cells };
}

const when = (r: HistoryRow) => `${r.day}T${r.localTime}`;
const newestFirst = (a: HistoryRow, b: HistoryRow) => when(b).localeCompare(when(a)) || a.id.localeCompare(b.id);

const SORTS: Readonly<Record<HistoryQuery['sort'], (a: HistoryRow, b: HistoryRow) => number>> = {
  dateDesc: newestFirst,
  dateAsc: (a, b) => when(a).localeCompare(when(b)) || newestFirst(a, b),
  medicine: (a, b) =>
    a.medicationName.toLowerCase().localeCompare(b.medicationName.toLowerCase()) || newestFirst(a, b),
  status: (a, b) => STATUS_ORDER.indexOf(a.outcome) - STATUS_ORDER.indexOf(b.outcome) || newestFirst(a, b),
};

/** Filter (range, medicine, outcome, literal case-insensitive search), sort, then one page. */
export function queryHistory(rows: readonly HistoryRow[], query: HistoryQuery): HistoryPage {
  const needle = query.search?.trim().toLowerCase() ?? '';
  const filtered = rows.filter(
    (r) =>
      containsDay(query, r.day) &&
      (!query.medicationId || r.medicationId === query.medicationId) &&
      (!query.outcome || r.outcome === query.outcome) &&
      (needle === '' || r.medicationName.toLowerCase().includes(needle)),
  );
  const sorted = [...filtered].sort(SORTS[query.sort]);
  return { total: filtered.length, rows: sorted.slice(query.offset, query.offset + query.limit) };
}

export function bucketStart(day: DayKey, bucket: TrendBucket): DayKey {
  return bucket === 'week' ? weekOf(day).from : monthOf(day).from;
}

/** Per medicine, counts per week or month; only buckets with data (the screen fills gaps). */
export function trendBuckets(rows: readonly HistoryRow[], range: DayRange, bucket: TrendBucket): TrendSeries[] {
  const inRange = rows.filter(isDoseRow).filter((r) => containsDay(range, r.day));
  return [...groupBy(inRange, (r) => r.medicationId).values()]
    .map((group) => ({
      medicationId: group[0].medicationId,
      name: group[0].medicationName,
      points: [...groupBy(group, (r) => bucketStart(r.day, bucket)).entries()]
        .map(([start, g]) => ({ start, ...counts(g) }))
        .sort((a, b) => a.start.localeCompare(b.start)),
    }))
    .sort(byName);
}
