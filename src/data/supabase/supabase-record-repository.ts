import type {
  HistoryOutcome,
  HistoryPage,
  HistoryQuery,
  HistorySort,
  RecordContext,
  RecordScope,
  RecordSummary,
  TrendBucket,
  TrendSeries,
} from '../record-types';
import type { MissedReport } from '../missed-report-types';
import type { RecordRepository } from '../repository';
import type { DayKey } from '../types';

import { isGatewayError, isUuid, type GatewayResult } from './gateway';
import type { Hub } from './realtime-hub';
import {
  assertPairing,
  assertRange,
  assertTrend,
  assertWeekStart,
  checkHistoryQuery,
  RECORD_MESSAGES,
  recordReadError,
} from './record-errors';
import type { RecordGateway, RecordHistoryArgs } from './record-gateway';
import {
  contextFromRow,
  historyPageFromRow,
  missedReportFromRow,
  summaryFromRow,
  trendFromRow,
} from './record-row-mapper';
import { ReadError } from './read-error';

const SORTS: Readonly<Record<HistorySort, RecordHistoryArgs['p_sort']>> = {
  dateDesc: 'date_desc',
  dateAsc: 'date_asc',
  medicine: 'medicine',
  status: 'status',
};

const OUTCOMES: Readonly<Record<HistoryOutcome, NonNullable<RecordHistoryArgs['p_outcome']>>> = {
  onTime: 'on_time',
  late: 'late',
  skipped: 'skipped',
  notConfirmed: 'not_confirmed',
  asNeeded: 'as_needed',
};

/** The pairing for a companion read, validated before any call; null for the user's own. */
function pairingOf(scope: RecordScope): string | null {
  if (scope.kind === 'self') return null;
  assertPairing(scope.pairingId);
  return scope.pairingId;
}

/**
 * Record on Supabase (it-6 D5). Read only: every argument is checked before any call, every
 * row is checked after it, and one bad row fails the whole read. Live updates come from the
 * existing dose_events signal on the hub; there is no new subscription.
 */
export class SupabaseRecordRepository implements RecordRepository {
  private readonly gateway: RecordGateway;
  private readonly hub: Hub;

  constructor(gateway: RecordGateway, hub: Hub) {
    this.gateway = gateway;
    this.hub = hub;
  }

  async context(scope: RecordScope): Promise<RecordContext> {
    const pairing = pairingOf(scope);
    return this.read(await this.gateway.context(pairing), contextFromRow);
  }

  async summary(scope: RecordScope, from: DayKey, to: DayKey): Promise<RecordSummary> {
    const pairing = pairingOf(scope);
    assertRange(from, to);
    return this.read(await this.gateway.summary(from, to, pairing), summaryFromRow);
  }

  async history(scope: RecordScope, query: HistoryQuery): Promise<HistoryPage> {
    const pairing = pairingOf(scope);
    const search = checkHistoryQuery(query);
    if (query.medicationId !== undefined && !isUuid(query.medicationId)) {
      throw new ReadError('invalid', RECORD_MESSAGES.invalidQuery);
    }
    const args: RecordHistoryArgs = {
      p_from: query.from,
      p_to: query.to,
      p_medication_id: query.medicationId ?? null,
      p_outcome: query.outcome ? OUTCOMES[query.outcome] : null,
      p_search: search,
      p_sort: SORTS[query.sort],
      p_limit: query.limit,
      p_offset: query.offset,
      p_pairing_id: pairing,
    };
    return this.read(await this.gateway.history(args), historyPageFromRow);
  }

  async trend(from: DayKey, to: DayKey, bucket: TrendBucket): Promise<TrendSeries[]> {
    assertTrend(from, to, bucket);
    return this.read(await this.gateway.trend(from, to, bucket), trendFromRow);
  }

  /** The caller's own report only (it-14 D4); a malformed answer reads as no report. */
  async missedReport(): Promise<MissedReport | null> {
    const result = await this.gateway.missedReport();
    if (isGatewayError(result)) throw recordReadError(result.error);
    return missedReportFromRow(result.data);
  }

  /** Another person's week, or a week with no report, is { marked: false } on the server: no error. */
  async markMissedReportRead(weekStart: DayKey): Promise<void> {
    assertWeekStart(weekStart);
    const result = await this.gateway.markMissedReportRead(weekStart);
    if (isGatewayError(result)) throw recordReadError(result.error);
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  private read<T>(result: GatewayResult, map: (data: unknown) => T | null): T {
    if (isGatewayError(result)) throw recordReadError(result.error);
    const mapped = map(result.data);
    if (mapped === null) throw new ReadError('invalid', RECORD_MESSAGES.unknown);
    return mapped;
  }
}
