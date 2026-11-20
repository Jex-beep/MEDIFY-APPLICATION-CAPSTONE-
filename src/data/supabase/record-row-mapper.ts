import type {
  HistoryOutcome,
  HistoryPage,
  HistoryRow,
  MedicineCounts,
  OutcomeCounts,
  PeriodCell,
  RecordContext,
  RecordMedicine,
  RecordSummary,
  TrendPoint,
  TrendSeries,
} from '../record-types';
import type { MissedReport } from '../missed-report-types';
import { addDays, fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';

import { bool, isRow, nullableDate, oneOf, PERIODS, str, type Row } from './row-guards';

/**
 * Record rows from the server, never trusted (it-6 D5). Each mapper returns null when anything
 * is off; the repository then fails the whole read, so a screen never shows partial numbers.
 */

const OUTCOMES: Readonly<Record<string, HistoryOutcome>> = {
  on_time: 'onTime',
  late: 'late',
  skipped: 'skipped',
  not_confirmed: 'notConfirmed',
  // History only (it-9 D6): an as-needed intake. Summaries never carry it.
  as_needed: 'asNeeded',
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const LOCAL_STAMP = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/;

function day(row: Row, key: string): string | undefined {
  const value = row[key];
  return isValidDayKey(value) ? value : undefined;
}

/** A day key or null; undefined when present but invalid. */
function nullableDay(row: Row, key: string): string | null | undefined {
  return row[key] === null || row[key] === undefined ? null : day(row, key);
}

function nullableTime(row: Row, key: string): string | null | undefined {
  const value = row[key];
  if (value === null || value === undefined) return null;
  return typeof value === 'string' && HHMM.test(value) ? value : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function counts(row: Row): OutcomeCounts | null {
  const onTime = count(row.on_time);
  const late = count(row.late);
  const skipped = count(row.skipped);
  const notConfirmed = count(row.not_confirmed);
  if (onTime === undefined || late === undefined || skipped === undefined || notConfirmed === undefined) return null;
  return { onTime, late, skipped, notConfirmed };
}

function all<T>(value: unknown, map: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const items = value.map(map);
  return items.every((i): i is T => i !== null) ? items : null;
}

function medicine(value: unknown): RecordMedicine | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const name = str(value, 'name');
  const dosage = str(value, 'dosage');
  const isStopped = bool(value, 'is_stopped');
  if (!id || !name || !dosage || isStopped === undefined) return null;
  return { id, name, dosage, isStopped };
}

export function contextFromRow(value: unknown): RecordContext | null {
  if (!isRow(value)) return null;
  const localToday = day(value, 'local_today');
  const earliestDay = nullableDay(value, 'earliest_day');
  const timezone = str(value, 'timezone');
  const displayName = typeof value.display_name === 'string' ? value.display_name : undefined;
  const medicines = all(value.medicines, medicine);
  if (!localToday || earliestDay === undefined || !timezone || displayName === undefined || !medicines) return null;
  return { displayName, timezone, localToday, earliestDay, medicines };
}

function medicineCounts(value: unknown): MedicineCounts | null {
  if (!isRow(value)) return null;
  const medicationId = str(value, 'medication_id');
  const name = str(value, 'name');
  const dosage = str(value, 'dosage');
  const c = counts(value);
  return medicationId && name && dosage && c ? { medicationId, name, dosage, ...c } : null;
}

function cell(value: unknown): PeriodCell | null {
  if (!isRow(value)) return null;
  const d = day(value, 'day');
  const period = oneOf(value.period, PERIODS);
  const c = counts(value);
  return d && period && c ? { day: d, period, ...c } : null;
}

export function summaryFromRow(value: unknown): RecordSummary | null {
  if (!isRow(value)) return null;
  const from = day(value, 'from');
  const to = day(value, 'to');
  const generated = typeof value.generated_local === 'string' ? LOCAL_STAMP.exec(value.generated_local) : null;
  const totals = isRow(value.totals) ? counts(value.totals) : null;
  const byMedicine = all(value.by_medicine, medicineCounts);
  const cells = all(value.cells, cell);
  if (!from || !to || !generated || !isValidDayKey(generated[1]) || !totals || !byMedicine || !cells) return null;
  return { from, to, generatedLocal: generated[0], totals, byMedicine, cells };
}

export function historyRowFrom(value: unknown): HistoryRow | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const medicationId = str(value, 'medication_id');
  const medicationName = str(value, 'medication_name');
  const dosage = str(value, 'dosage');
  const form = typeof value.form === 'string' ? value.form : value.form === null ? '' : undefined;
  const d = day(value, 'local_day');
  const localTime = nullableTime(value, 'local_time');
  const period = oneOf(value.period, PERIODS);
  const outcome = typeof value.outcome === 'string' ? OUTCOMES[value.outcome] : undefined;
  const window = value.window_name === null || value.window_name === undefined ? null : oneOf(value.window_name, PERIODS);
  const confirmedDay = nullableDay(value, 'confirmed_local_day');
  const confirmedTime = nullableTime(value, 'confirmed_local_time');
  const skippedTime = nullableTime(value, 'skipped_local_time');
  const withdrawnTime = nullableTime(value, 'withdrawn_local_time');
  if (!id || !medicationId || !medicationName || !dosage || form === undefined || !d || !localTime) return null;
  if (!period || !outcome || window === undefined || confirmedDay === undefined) return null;
  if (confirmedTime === undefined || skippedTime === undefined || withdrawnTime === undefined) return null;
  return {
    id, medicationId, medicationName, dosage, form, day: d, localTime, window, period, outcome,
    confirmedDay, confirmedTime, skippedTime, withdrawnTime,
  };
}

export function historyPageFromRow(value: unknown): HistoryPage | null {
  if (!isRow(value)) return null;
  const total = count(value.total);
  const rows = all(value.rows, historyRowFrom);
  return total !== undefined && rows ? { total, rows } : null;
}

function point(value: unknown): TrendPoint | null {
  if (!isRow(value)) return null;
  const start = day(value, 'start');
  const c = counts(value);
  return start && c ? { start, ...c } : null;
}

function series(value: unknown): TrendSeries | null {
  if (!isRow(value)) return null;
  const medicationId = str(value, 'medication_id');
  const name = str(value, 'name');
  const points = all(value.points, point);
  return medicationId && name && points ? { medicationId, name, points } : null;
}

export function trendFromRow(value: unknown): TrendSeries[] | null {
  return all(value, series);
}

const WEEK_DAYS = 6;
const MONDAY = 1;

/**
 * my_missed_report() (it-14 D4). Null when there is no report, and also when anything is off:
 * the card is a reminder, so a bad answer shows nothing rather than failing Record.
 */
export function missedReportFromRow(value: unknown): MissedReport | null {
  if (!isRow(value)) return null;
  const weekStart = day(value, 'week_start');
  const weekEnd = day(value, 'week_end');
  const compiledCount = count(value.compiled_count);
  const missedCount = count(value.missed_count);
  const readAt = nullableDate(value, 'read_at');
  if (!weekStart || !weekEnd || compiledCount === undefined || missedCount === undefined || readAt === undefined) {
    return null;
  }
  const monday = fromDayKey(weekStart);
  if (monday.getDay() !== MONDAY || toDayKey(addDays(monday, WEEK_DAYS)) !== weekEnd) return null;
  return { weekStart, weekEnd, compiledCount, missedCount, readAt };
}
