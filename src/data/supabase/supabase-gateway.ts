import type { SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import type { DbError, DoseGateway, GatewayResult, MedicineGateway } from './gateway';

/**
 * supabase-js implementation of the gateway port. Thin by design: no rules live here, only
 * the calls and the error classification. Covered by the integration test (excluded from
 * unit coverage).
 */
interface RawError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

const JWT_CODES = new Set(['PGRST301', 'PGRST302', 'PGRST303', '401']);

export function classifyError(error: RawError, status: number): DbError {
  const message = error.message ?? '';
  if (status === 401 || JWT_CODES.has(error.code ?? '') || /jwt/i.test(message)) {
    return { kind: 'auth' };
  }
  if (status === 0 || (!error.code && /fetch|network|timed? ?out/i.test(message))) {
    return { kind: 'network' };
  }
  return {
    kind: 'db',
    code: error.code ?? '',
    message,
    details: error.details ?? undefined,
    hint: error.hint ?? undefined,
  };
}

type Response = { data: unknown; error: RawError | null; status: number };

async function run(request: PromiseLike<Response>): Promise<GatewayResult> {
  try {
    const { data, error, status } = await request;
    return error ? { error: classifyError(error, status) } : { data };
  } catch {
    return { error: { kind: 'network' } };
  }
}

const MEDICINE_SELECT =
  '*, schedule_entries(*), regimen_steps(*), medication_regimen_versions(*)';

export function createDoseGateway(client: SupabaseClient): DoseGateway {
  const rpc = (fn: string, args?: Record<string, unknown>) => run(client.rpc(fn, args));
  return {
    fetchDay: (fromIso, toIso) =>
      run(
        client
          .from('v_day_doses')
          .select('*')
          .eq('is_as_needed', false)
          .gte('scheduled_for', fromIso)
          .lt('scheduled_for', toIso)
          .order('scheduled_for', { ascending: true }),
      ),
    fetchDose: (id) => run(client.from('v_day_doses').select('*').eq('id', id).maybeSingle()),
    confirm: (id, late) =>
      rpc('confirm_dose', {
        p_dose_event_id: id,
        p_late: late,
        p_source: Platform.OS === 'web' ? 'web' : 'mobile',
      }),
    skip: (id) => rpc('skip_dose', { p_dose_event_id: id }),
    withdraw: (id) => rpc('withdraw_dose', { p_dose_event_id: id }),
    topUp: () => rpc('top_up_my_dose_events'),
    fetchProfile: () => run(client.from('profiles').select('id, display_name').maybeSingle()),
  };
}

export function createMedicineGateway(client: SupabaseClient): MedicineGateway {
  const rpc = (fn: string, args?: Record<string, unknown>) => run(client.rpc(fn, args));
  return {
    listMedicines: () =>
      run(client.from('medications').select(MEDICINE_SELECT).order('created_at')),
    getMedicine: (id) =>
      run(client.from('medications').select(MEDICINE_SELECT).eq('id', id).maybeSingle()),
    saveMedicine: (payload) => rpc('save_medicine', { p_payload: payload }),
    previewChange: (id, payload) =>
      rpc('preview_medicine_change', { p_medication_id: id, p_payload: payload }),
    stop: (id) => rpc('stop_medicine', { p_medication_id: id }),
    start: (id) => rpc('start_medicine', { p_medication_id: id }),
  };
}
