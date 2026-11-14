import type { DayKey, PeriodOfDay } from './types';

/** Record (iteration 6, D5). What a decided dose counts as; due or future doses never appear. */
export type DoseOutcome = 'onTime' | 'late' | 'skipped' | 'notConfirmed';

/**
 * What a History row shows (it-9 D6): a decided scheduled dose, or an as-needed intake. Intakes
 * appear in History only; every count and summary keeps DoseOutcome, so adherence never
 * includes one.
 */
export type HistoryOutcome = DoseOutcome | 'asNeeded';

export interface OutcomeCounts {
  onTime: number;
  late: number;
  skipped: number;
  notConfirmed: number;
}

/** Whose record: the signed-in user's own, or a primary user's through a pairing (FR-25). */
export type RecordScope = { kind: 'self' } | { kind: 'companion'; pairingId: string };

export interface RecordMedicine {
  id: string;
  name: string;
  dosage: string;
  isStopped: boolean;
}

export interface RecordContext {
  displayName: string;
  timezone: string;
  /** The owner's date today, from the server (never the device date, C41). */
  localToday: DayKey;
  /** The owner-local day of the first scheduled dose, or null when there is none. */
  earliestDay: DayKey | null;
  medicines: readonly RecordMedicine[];
}

export type MedicineCounts = OutcomeCounts & { medicationId: string; name: string; dosage: string };
export type PeriodCell = OutcomeCounts & { day: DayKey; period: PeriodOfDay };

export interface RecordSummary {
  from: DayKey;
  to: DayKey;
  /** "yyyy-mm-ddTHH:mm" in the owner's timezone. */
  generatedLocal: string;
  totals: OutcomeCounts;
  /** By name. */
  byMedicine: readonly MedicineCounts[];
  /** By day, then morning / afternoon / evening. Only cells with decided doses. */
  cells: readonly PeriodCell[];
}

export type HistorySort = 'dateDesc' | 'dateAsc' | 'medicine' | 'status';

export interface HistoryQuery {
  from: DayKey;
  to: DayKey;
  medicationId?: string;
  outcome?: HistoryOutcome;
  search?: string;
  sort: HistorySort;
  offset: number;
  limit: number;
}

export interface HistoryRow {
  id: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  form: string;
  /** Owner-local day and "HH:mm" of the scheduled time (or the window start). */
  day: DayKey;
  localTime: string;
  /** The window for a window dose, otherwise null. */
  window: PeriodOfDay | null;
  period: PeriodOfDay;
  outcome: HistoryOutcome;
  confirmedDay: DayKey | null;
  confirmedTime: string | null;
  skippedTime: string | null;
  /** The last Undo of a confirmation, if any (FR-21a). */
  withdrawnTime: string | null;
}

/** A History row that is a scheduled dose: the only kind a summary, trend or report may count. */
export type DoseHistoryRow = HistoryRow & { outcome: DoseOutcome };

export interface HistoryPage {
  total: number;
  rows: readonly HistoryRow[];
}

export type TrendPoint = OutcomeCounts & { start: DayKey };

export interface TrendSeries {
  medicationId: string;
  name: string;
  points: readonly TrendPoint[];
}

export type TrendBucket = 'week' | 'month';
