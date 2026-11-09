import type { SupabaseClient } from '@supabase/supabase-js';

import type { CompanionGateway } from './companion-gateway';
import { runRequest } from './supabase-gateway';

/**
 * supabase-js implementation of the companion port. Thin: no rules, only calls. Excluded from
 * unit coverage; tests/integration/companions.int.test.ts exercises every call against the
 * local stack.
 */
export function createCompanionGateway(client: SupabaseClient): CompanionGateway {
  const rpc = (fn: string, args?: Record<string, unknown>) => runRequest(client.rpc(fn, args));
  return {
    myPairings: () => rpc('my_pairings'),
    invite: (phone) => rpc('invite_companion', { p_phone: phone }),
    accept: (id) => rpc('accept_pairing', { p_id: id }),
    decline: (id) => rpc('decline_pairing', { p_id: id }),
    setStatus: (id, status) => rpc('set_pairing_status', { p_id: id, p_status: status }),
    leave: (id) => rpc('leave_pairing', { p_id: id }),
    medicines: (pairingId) => rpc('companion_medicines', { p_pairing_id: pairingId }),
    day: (pairingId, fromIso, toIso) =>
      rpc('companion_day_doses', { p_pairing_id: pairingId, p_from: fromIso, p_to: toIso }),
    listNotices: () =>
      runRequest(
        client
          .from('notices')
          .select('id, kind, pairing_id, payload, created_at, read_at')
          .order('created_at', { ascending: false })
          .limit(50),
      ),
    markNoticesRead: (ids) => rpc('mark_notices_read', { p_ids: ids }),
  };
}
