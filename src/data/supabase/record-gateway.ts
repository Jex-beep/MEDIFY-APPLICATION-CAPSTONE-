import type { GatewayResult } from './gateway';

/** record_history's arguments, exactly as the RPC takes them (snake_case values). */
export interface RecordHistoryArgs {
  p_from: string;
  p_to: string;
  p_medication_id: string | null;
  p_outcome: 'on_time' | 'late' | 'skipped' | 'not_confirmed' | 'as_needed' | null;
  p_search: string | null;
  p_sort: 'date_desc' | 'date_asc' | 'medicine' | 'status';
  p_limit: number;
  p_offset: number;
  p_pairing_id: string | null;
}

/** The port between the record repository and supabase-js (it-6 D5). Plain JSON or an error. */
export interface RecordGateway {
  /** record_context(p_pairing_id). */
  context(pairingId: string | null): Promise<GatewayResult>;
  /** record_summary(p_from, p_to, p_pairing_id). */
  summary(from: string, to: string, pairingId: string | null): Promise<GatewayResult>;
  history(args: RecordHistoryArgs): Promise<GatewayResult>;
  /** record_trend(p_from, p_to, p_bucket): the caller's own data only. */
  trend(from: string, to: string, bucket: 'week' | 'month'): Promise<GatewayResult>;
  /** my_missed_report(): the caller's own weekly report, or null (it-14 D4). */
  missedReport(): Promise<GatewayResult>;
  /** mark_missed_report_read(p_week_start): { marked: boolean }. */
  markMissedReportRead(weekStart: string): Promise<GatewayResult>;
}
