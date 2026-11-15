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

export async function runRequest(request: PromiseLike<Response>): Promise<GatewayResult> {
  try {
    const { data, error, status } = await request;
    return error ? { error: classifyError(error, status) } : { data };
  } catch {
    return { error: { kind: 'network' } };
  }
}

const SIGNED_OUT: GatewayResult = { error: { kind: 'auth' } };

/** The signed-in user's id from the client session, for the owner filters. */
async function currentUserId(client: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await client.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Runs an owner-scoped read. RLS already limits rows to the owner; the explicit owner filter
 * is belt and braces, so no future policy can mix another person's rows in (it-4 D13).
 */
async function asOwner(
  client: SupabaseClient,
  build: (userId: string) => PromiseLike<Response>,
): Promise<GatewayResult> {
  const userId = await currentUserId(client);
  return userId ? runRequest(build(userId)) : SIGNED_OUT;
}

const MEDICINE_SELECT =
  '*, schedule_entries(*), regimen_steps(*), medication_regimen_versions(*)';

export function createDoseGateway(client: SupabaseClient): DoseGateway {
  const rpc = (fn: string, args?: Record<string, unknown>) => runRequest(client.rpc(fn, args));
  return {
    fetchDay: (fromIso, toIso) =>
      asOwner(client, (userId) =>
        client
          .from('v_day_doses')
          .select('*')
          .eq('owner_id', userId)
          .gte('scheduled_for', fromIso)
          .lt('scheduled_for', toIso)
          .order('scheduled_for', { ascending: true }),
      ),
    fetchDose: (id) =>
      asOwner(client, (userId) =>
        client.from('v_day_doses').select('*').eq('owner_id', userId).eq('id', id).maybeSingle(),
      ),
    confirm: (id, late) =>
      rpc('confirm_dose', {
        p_dose_event_id: id,
        p_late: late,
        p_source: Platform.OS === 'web' ? 'web' : 'mobile',
      }),
    skip: (id) => rpc('skip_dose', { p_dose_event_id: id }),
    withdraw: (id) => rpc('withdraw_dose', { p_dose_event_id: id }),
    topUp: () => rpc('top_up_my_dose_events'),
    fetchProfile: () =>
      asOwner(client, (userId) =>
        client.from('profiles').select('id, display_name').eq('id', userId).maybeSingle(),
      ),
    recordSync: () => rpc('record_sync'),
    recordAction: async (input) => {
      // Never one account's queue under another session (it-11 D8); the server checks too.
      if ((await currentUserId(client)) !== input.ownerId) return SIGNED_OUT;
      return rpc('record_dose_action', {
        p_request_id: input.requestId,
        p_dose_event_id: input.doseId,
        p_action: input.action,
        p_acted_at: input.actedAt,
        p_sent_at: input.sentAt,
        p_owner_id: input.ownerId,
        p_source: Platform.OS === 'web' ? 'web' : 'mobile',
      });
    },
  };
}

export function createMedicineGateway(client: SupabaseClient): MedicineGateway {
  const rpc = (fn: string, args?: Record<string, unknown>) => runRequest(client.rpc(fn, args));
  return {
    listMedicines: () =>
      asOwner(client, (userId) =>
        client.from('medications').select(MEDICINE_SELECT).eq('owner_id', userId).order('created_at'),
      ),
    getMedicine: (id) =>
      asOwner(client, (userId) =>
        client.from('medications').select(MEDICINE_SELECT).eq('owner_id', userId).eq('id', id).maybeSingle(),
      ),
    saveMedicine: (payload) => rpc('save_medicine', { p_payload: payload }),
    previewChange: (id, payload) =>
      rpc('preview_medicine_change', { p_medication_id: id, p_payload: payload }),
    stop: (id) => rpc('stop_medicine', { p_medication_id: id }),
    start: (id) => rpc('start_medicine', { p_medication_id: id }),
  };
}
