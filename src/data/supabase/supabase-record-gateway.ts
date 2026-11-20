import type { SupabaseClient } from '@supabase/supabase-js';

import type { RecordGateway } from './record-gateway';
import { runRequest } from './supabase-gateway';

/**
 * supabase-js implementation of the record port. Thin: no rules, only calls. Excluded from
 * unit coverage; tests/integration/record.int.test.ts exercises every call against the stack.
 */
export function createRecordGateway(client: SupabaseClient): RecordGateway {
  return {
    context: (pairingId) => runRequest(client.rpc('record_context', { p_pairing_id: pairingId })),
    summary: (from, to, pairingId) =>
      runRequest(client.rpc('record_summary', { p_from: from, p_to: to, p_pairing_id: pairingId })),
    history: (args) => runRequest(client.rpc('record_history', { ...args })),
    trend: (from, to, bucket) =>
      runRequest(client.rpc('record_trend', { p_from: from, p_to: to, p_bucket: bucket })),
    missedReport: () => runRequest(client.rpc('my_missed_report')),
    markMissedReportRead: (weekStart) =>
      runRequest(client.rpc('mark_missed_report_read', { p_week_start: weekStart })),
  };
}
