/**
 * As-needed doses against the local Supabase stack (iteration 9, D1 to D6): a record shows on
 * Today, the same request id never records twice, a second record within the hour asks first,
 * Undo restores the count, a scheduled medicine is refused, anon can call nothing, and History
 * lists the intake as "As needed".
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... MEDIFY_INT=1 npm run test:int
 *
 * Uses 0917 000 0020. Without the service key, leftovers from an earlier run cannot be removed
 * and sign-up fails with a message. The key is read from the shell only.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { AsNeededDay } from '../../src/data/as-needed-types';
import { asNeededDayFromPayload } from '../../src/data/supabase/as-needed-row-mapper';
import { historyPageFromRow } from '../../src/data/supabase/record-row-mapper';
import { newRequestId } from '../../src/lib/request-id';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey);
const describeInt = isEnabled ? describe : describe.skip;

const PHONE = '+639170000020';
const PASSWORD = 'integration-test-pw';
const HOUR_MS = 3_600_000;

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function removeLeftovers(): Promise<void> {
  if (!serviceKey) return;
  const admin = newClient(serviceKey);
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 });
  const leftovers = (data?.users ?? []).filter((u) => u.phone === PHONE.slice(1));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

/** Today in Manila as YYYY-MM-DD. */
function manilaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function medicine(name: string, regimen: Record<string, unknown>) {
  return { name, dosage: '500 mg', form: 'tablet', meal_requirement: 'none', priority: 'medium', regimen };
}

describeInt('As-needed doses on the local Supabase stack', () => {
  const a = newClient();
  const anon = newClient();
  let medId = '';
  let scheduledId = '';
  let firstId = '';
  let secondId = '';

  const rpc = (fn: string, args: Record<string, unknown>) => a.rpc(fn, args);
  const record = (medicationId: string, requestId: string, acknowledgeRecent = false) =>
    rpc('record_as_needed_dose', {
      p_medication_id: medicationId,
      p_request_id: requestId,
      p_acknowledge_recent: acknowledgeRecent,
      p_source: 'web',
    });
  const today = async (): Promise<AsNeededDay> => {
    const now = Date.now();
    const res = await rpc('as_needed_today', {
      p_from: new Date(now - 12 * HOUR_MS).toISOString(),
      p_to: new Date(now + 12 * HOUR_MS).toISOString(),
    });
    expect(res.error).toBeNull();
    const day = asNeededDayFromPayload(res.data);
    if (!day) throw new Error('as_needed_today returned a payload the app cannot read');
    return day;
  };
  const remaining = async () =>
    (await a.from('v_supply').select('remaining_units').eq('medication_id', medId).single()).data?.remaining_units;

  beforeAll(removeLeftovers);
  afterAll(async () => {
    await a.auth.signOut({ scope: 'local' });
    await removeLeftovers();
  });

  it('1. a new account saves an as-needed and a scheduled medicine, and counts 20', async () => {
    const created = await a.auth.signUp({
      phone: PHONE,
      password: PASSWORD,
      options: { data: { display_name: 'Int AsNeeded', timezone: 'Asia/Manila' } },
    });
    expect(created.error).toBeNull();
    const verified = await a.auth.verifyOtp({ phone: PHONE, token: '123456', type: 'sms' });
    if (verified.error) {
      throw new Error(`${PHONE} already has an account: set SUPABASE_SERVICE_ROLE_KEY to clean it up first.`);
    }
    const saved = await rpc('save_medicine', { p_payload: medicine('IntParacetamol', { type: 'asNeeded' }) });
    expect(saved.error).toBeNull();
    medId = saved.data.medication_id;
    const scheduled = await rpc('save_medicine', {
      p_payload: medicine('IntScheduled', {
        type: 'daily',
        slots: [{ timing: { kind: 'window', window: 'evening' } }],
      }),
    });
    expect(scheduled.error).toBeNull();
    scheduledId = scheduled.data.medication_id;
    expect((await rpc('record_refill', { p_medication_id: medId, p_units: 20 })).error).toBeNull();
    const day = await today();
    expect(day.medicines.map((m) => m.name)).toEqual(['IntParacetamol']);
    expect(day.medicines[0].lastTakenAt).toBeNull();
  });

  it('2. a record shows on Today, takes one from the count, and Undo is open for two hours', async () => {
    firstId = newRequestId();
    const res = await record(medId, firstId);
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ id: firstId, medication_id: medId, replayed: false });
    expect(new Date(res.data.undo_until).getTime() - new Date(res.data.taken_at).getTime()).toBe(2 * HOUR_MS);
    const [med] = (await today()).medicines;
    expect(med.todayIntakes.map((i) => i.id)).toEqual([firstId]);
    expect(med.lastTakenAt?.getTime()).toBe(new Date(res.data.taken_at).getTime());
    expect(await remaining()).toBe(19);
  });

  it('3. the same request id again records nothing more', async () => {
    const res = await record(medId, firstId);
    expect(res.error).toBeNull();
    expect(res.data.replayed).toBe(true);
    expect((await today()).medicines[0].todayIntakes).toHaveLength(1);
    expect(await remaining()).toBe(19);
  });

  it('4. a second record within the hour asks first; acknowledged, it records', async () => {
    secondId = newRequestId();
    const asked = await record(medId, secondId);
    expect(asked.error?.code).toBe('MDR02');
    expect((await today()).medicines[0].todayIntakes).toHaveLength(1);
    const res = await record(medId, secondId, true);
    expect(res.error).toBeNull();
    expect((await today()).medicines[0].todayIntakes.map((i) => i.id)).toEqual([secondId, firstId]);
    expect(await remaining()).toBe(18);
  });

  it('5. Undo leaves one intake and restores the count; a second Undo is refused', async () => {
    expect((await rpc('withdraw_as_needed_dose', { p_intake_id: secondId })).error).toBeNull();
    expect((await today()).medicines[0].todayIntakes.map((i) => i.id)).toEqual([firstId]);
    expect(await remaining()).toBe(19);
    expect((await rpc('withdraw_as_needed_dose', { p_intake_id: secondId })).error?.code).toBe('MDU01');
  });

  it('6. a scheduled medicine is refused (NOT_AS_NEEDED)', async () => {
    expect((await record(scheduledId, newRequestId())).error?.code).toBe('MDR01');
  });

  it('7. anon can call none of the as-needed functions and reads no intake', async () => {
    const now = Date.now();
    const calls = await Promise.all([
      anon.rpc('record_as_needed_dose', { p_medication_id: medId, p_request_id: newRequestId() }),
      anon.rpc('withdraw_as_needed_dose', { p_intake_id: firstId }),
      anon.rpc('as_needed_today', {
        p_from: new Date(now).toISOString(),
        p_to: new Date(now + HOUR_MS).toISOString(),
      }),
    ]);
    for (const res of calls) expect(res.error).not.toBeNull();
    const read = await anon.from('as_needed_intakes').select('id');
    expect(read.data ?? []).toHaveLength(0);
  });

  it('8. History lists the intake as "As needed", and the status filter finds it', async () => {
    const day = manilaToday();
    const args = {
      p_from: day,
      p_to: day,
      p_medication_id: null,
      p_search: null,
      p_sort: 'date_desc',
      p_limit: 25,
      p_offset: 0,
      p_pairing_id: null,
    };
    const all = await rpc('record_history', { ...args, p_outcome: null });
    expect(all.error).toBeNull();
    const page = historyPageFromRow(all.data);
    expect(page?.rows.filter((r) => r.outcome === 'asNeeded').map((r) => r.id)).toEqual([firstId]);
    const filtered = historyPageFromRow((await rpc('record_history', { ...args, p_outcome: 'as_needed' })).data);
    expect(filtered?.total).toBe(1);
    expect(filtered?.rows[0]).toMatchObject({ outcome: 'asNeeded', medicationName: 'IntParacetamol' });
  });
});
