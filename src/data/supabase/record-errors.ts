import type { HistoryQuery, TrendBucket } from '../record-types';
import type { DayKey } from '../types';

import { isUuid, type DbError } from './gateway';
import { ReadError } from './read-error';
import { RPC_MESSAGES } from './rpc-errors';

/** Plain-language Record errors (it-6 D5). No SQLSTATE is ever shown. */
export const RECORD_MESSAGES = {
  network: 'We could not reach Medify. Check your internet connection and try again.',
  invalidRange: 'Choose a date range of up to one year, with the start on or before the end.',
  invalidQuery: 'Medify could not search your record that way. Clear the filters and try again.',
  signedOut: RPC_MESSAGES.signedOut,
  unknown: RPC_MESSAGES.unknown,
} as const;

export function accessLostMessage(name = 'this person'): string {
  return `You can no longer see ${name}'s record. They may have paused or ended the arrangement, or their account isn't active.`;
}

/** The ReadError for a failed Record read. */
export function recordReadError(error: DbError): ReadError {
  if (error.kind === 'network') return new ReadError('network', RECORD_MESSAGES.network);
  if (error.kind === 'auth') return new ReadError('auth', RECORD_MESSAGES.signedOut);
  if (error.code === 'MDP01') return new ReadError('accessLost', accessLostMessage());
  if (error.code === 'MDV01') return new ReadError('invalid', RECORD_MESSAGES.invalidRange);
  return new ReadError('db', RECORD_MESSAGES.unknown);
}

// ---- Checks made before any call, mirroring the server (both backends use them) ----

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
export const MAX_SPAN_DAYS = 366;
export const MAX_WEEK_TREND_DAYS = 92;
export const MAX_LIMIT = 100;
export const MAX_OFFSET = 5000;
export const MAX_SEARCH = 60;

function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Inclusive days, or NaN for invalid keys. */
function span(from: DayKey, to: DayKey): number {
  if (!isDay(from) || !isDay(to)) return Number.NaN;
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
}

const invalid = (message: string = RECORD_MESSAGES.invalidRange) => new ReadError('invalid', message);

export function assertRange(from: DayKey, to: DayKey, maxDays: number = MAX_SPAN_DAYS): void {
  const days = span(from, to);
  if (!(days >= 1 && days <= maxDays)) throw invalid();
}

/** A pairing id the backend could never have made reads as lost access: the screen offers a way back. */
export function assertPairing(pairingId: string): void {
  if (!isUuid(pairingId)) throw new ReadError('accessLost', accessLostMessage());
}

/** The trimmed search, or null when empty. Throws when the query could never be valid. */
export function checkHistoryQuery(query: HistoryQuery): string | null {
  assertRange(query.from, query.to);
  const search = query.search?.trim() ?? '';
  const isBad =
    query.medicationId === '' ||
    !Number.isInteger(query.limit) || query.limit < 1 || query.limit > MAX_LIMIT ||
    !Number.isInteger(query.offset) || query.offset < 0 || query.offset > MAX_OFFSET ||
    search.length > MAX_SEARCH;
  if (isBad) throw invalid(RECORD_MESSAGES.invalidQuery);
  return search === '' ? null : search;
}

/** A weekly report's week starts on a Monday; anything else could never be one (it-14 D4). */
export function assertWeekStart(day: DayKey): void {
  if (!isDay(day) || new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) throw invalid();
}

export function assertTrend(from: DayKey, to: DayKey, bucket: TrendBucket): void {
  assertRange(from, to, bucket === 'week' ? MAX_WEEK_TREND_DAYS : MAX_SPAN_DAYS);
}
