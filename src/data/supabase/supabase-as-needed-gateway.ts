import type { SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import type { AsNeededGateway } from './as-needed-gateway';
import type { GatewayResult } from './gateway';
import { runRequest } from './supabase-gateway';

const SIGNED_OUT: GatewayResult = { error: { kind: 'auth' } };

/**
 * supabase-js implementation of the as-needed port. Thin: no rules, only calls. Excluded from
 * unit coverage; tests/integration/as-needed.int.test.ts exercises it against the stack.
 */
export function createAsNeededGateway(client: SupabaseClient): AsNeededGateway {
  const ownerId = async (): Promise<string | null> => {
    try {
      const { data } = await client.auth.getSession();
      return data.session?.user.id ?? null;
    } catch {
      return null;
    }
  };
  return {
    fetchToday: (fromIso, toIso) =>
      runRequest(client.rpc('as_needed_today', { p_from: fromIso, p_to: toIso })),
    record: ({ medicationId, requestId, acknowledgeRecent }) =>
      runRequest(
        client.rpc('record_as_needed_dose', {
          p_medication_id: medicationId,
          p_request_id: requestId,
          p_acknowledge_recent: acknowledgeRecent,
          p_source: Platform.OS === 'web' ? 'web' : 'mobile',
        }),
      ),
    withdraw: (intakeId) => runRequest(client.rpc('withdraw_as_needed_dose', { p_intake_id: intakeId })),
    fetchIntake: async (intakeId) => {
      const userId = await ownerId();
      if (!userId) return SIGNED_OUT;
      // RLS already limits rows to the owner; the owner filter is belt and braces.
      return runRequest(
        client
          .from('as_needed_intakes')
          .select('id, withdrawn_at')
          .eq('owner_id', userId)
          .eq('id', intakeId)
          .maybeSingle(),
      );
    },
  };
}
