import type { SupabaseClient } from '@supabase/supabase-js';

import type { GatewayResult } from './gateway';
import { runRequest } from './supabase-gateway';
import type { SupplyGateway } from './supply-gateway';

const SUPPLY_COLUMNS =
  'medication_id, owner_id, name, dosage, form, is_as_needed, stopped_at, remaining_units, ' +
  'refill_threshold_days, last_refill_at, is_tracked, doses_per_day, days_remaining, is_low, is_out';

const SIGNED_OUT: GatewayResult = { error: { kind: 'auth' } };

/**
 * supabase-js implementation of the supply port. Thin: no rules, only calls. Excluded from
 * unit coverage; tests/integration/supply.int.test.ts exercises every call against the stack.
 */
export function createSupplyGateway(client: SupabaseClient): SupplyGateway {
  const ownerId = async (): Promise<string | null> => {
    try {
      const { data } = await client.auth.getSession();
      return data.session?.user.id ?? null;
    } catch {
      return null;
    }
  };
  return {
    list: async () => {
      const userId = await ownerId();
      if (!userId) return SIGNED_OUT;
      // RLS already limits rows to the owner; the owner filter is belt and braces.
      return runRequest(
        client
          .from('v_supply')
          .select(SUPPLY_COLUMNS)
          .eq('owner_id', userId)
          .is('stopped_at', null)
          .order('name'),
      );
    },
    item: async (medicationId) => {
      const userId = await ownerId();
      if (!userId) return SIGNED_OUT;
      return runRequest(
        client
          .from('v_supply')
          .select(SUPPLY_COLUMNS)
          .eq('owner_id', userId)
          .eq('medication_id', medicationId)
          .maybeSingle(),
      );
    },
    refill: (medicationId, units) =>
      runRequest(client.rpc('record_refill', { p_medication_id: medicationId, p_units: units })),
    setThreshold: (medicationId, days) =>
      runRequest(client.rpc('set_supply_threshold', { p_medication_id: medicationId, p_days: days })),
  };
}
