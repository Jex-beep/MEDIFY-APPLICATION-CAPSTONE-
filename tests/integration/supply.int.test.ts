/**
 * Supply against the local Supabase stack (iteration 5): the first count, refills, stock that
 * follows confirm and Undo exactly (it-5 D2), the threshold, a live refill on a second device,
 * and the server-only claim. supabase-js and the anon key only, except the leftover cleanup,
 * which needs SUPABASE_SERVICE_ROLE_KEY in the shell (never in .env.local).
 *
 *   MEDIFY_INT=1 npm run test:int
 *
 * If 0917 000 0015 already exists and no service key is set, sign-up fails with a message.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey);
const describeInt = isEnabled ? describe : describe.skip;

const PHONE = '+639170000015';
const PASSWORD = 'integration-test-pw';
const EVENT_MS = 5000;

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function manilaTime(minutes: number): string {
  const at = new Date(Date.now() + minutes * 60_000);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at);
}

async function removeLeftovers(): Promise<void> {
  if (!serviceKey) return;
  const admin = newClient(serviceKey);
  const { data } = await admin.auth.admin.listUsers();
  const leftovers = (data?.users ?? []).filter((u) => u.phone === PHONE.slice(1));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

/** Waits until the inventory UPDATE listener is live; `next()` resolves on the next event. */
async function listenToInventory(client: SupabaseClient) {
  await client.realtime.setAuth();
  let pending: (() => void) | null = null;
  let count = 0;
  let markListening: () => void = () => {};
  const isListening = new Promise<void>((resolve) => (markListening = resolve));
  // The same subscription as the app's hub: no filter, RLS scopes it to this account.
  const channel: RealtimeChannel = client
    .channel('int-inventory')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'inventory' }, () => {
      count += 1;
      pending?.();
    })
    .on('system', {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === 'postgres_changes' && payload.status === 'ok') markListening();
    });
  await new Promise<void>((resolve, reject) => {
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') resolve();
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(`inventory: ${status}`));
    });
  });
  await Promise.race([
    isListening,
    new Promise<void>((_, reject) => setTimeout(() => reject(new Error('inventory: listener not ready')), 10_000)),
  ]);
  return {
    next(trigger: () => PromiseLike<unknown>): Promise<void> {
      const before = count;
      const arrived = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`inventory: no event within ${EVENT_MS} ms`)), EVENT_MS);
        pending = () => {
          if (count > before) {
            clearTimeout(timer);
            resolve();
          }
        };
      });
      return Promise.resolve(trigger()).then(() => arrived);
    },
  };
}

describeInt('Supply on the local Supabase stack', () => {
  const a = newClient();
  const second = newClient();
  let medId = '';
  let doseId = '';

  const supply = async () => {
    const { data, error } = await a.from('v_supply').select('*').eq('medication_id', medId).single();
    expect(error).toBeNull();
    return data as { remaining_units: number; is_tracked: boolean; refill_threshold_days: number };
  };
  const rpc = (fn: string, args: Record<string, unknown>) => a.rpc(fn, args);

  beforeAll(removeLeftovers);

  afterAll(async () => {
    await Promise.all(
      [a, second].map(async (client) => {
        await client.removeAllChannels();
        await client.auth.signOut({ scope: 'local' });
        client.realtime.disconnect();
      }),
    );
  });

  it('1. a new account saves a daily medicine; it is not counted yet', async () => {
    const created = await a.auth.signUp({
      phone: PHONE,
      password: PASSWORD,
      options: { data: { display_name: 'Int Supply', timezone: 'Asia/Manila' } },
    });
    expect(created.error).toBeNull();
    const verified = await a.auth.verifyOtp({ phone: PHONE, token: '123456', type: 'sms' });
    if (verified.error) {
      throw new Error(`${PHONE} already has an account: set SUPABASE_SERVICE_ROLE_KEY to clean it up first.`);
    }
    const saved = await rpc('save_medicine', {
      p_payload: {
        name: 'IntSupplyMed',
        dosage: '5 mg',
        form: 'tablet',
        meal_requirement: 'none',
        priority: 'high',
        regimen: { type: 'daily', slots: [{ timing: { kind: 'fixed', time: manilaTime(30) } }] },
      },
    });
    expect(saved.error).toBeNull();
    medId = saved.data.medication_id;
    const doses = await a
      .from('dose_events')
      .select('id, scheduled_for')
      .eq('medication_id', medId)
      .order('scheduled_for')
      .limit(1);
    doseId = doses.data?.[0]?.id ?? '';
    expect(doseId).not.toBe('');
    expect((await supply()).is_tracked).toBe(false);
  });

  it('2. the first count starts tracking', async () => {
    const counted = await rpc('record_refill', { p_medication_id: medId, p_units: 10 });
    expect(counted.error).toBeNull();
    expect(Number(counted.data.remaining_units)).toBe(10);
    expect(await supply()).toMatchObject({ remaining_units: 10, is_tracked: true });
  });

  it('3-4. confirm takes one, a second confirm is refused, Undo gives it back, re-confirm takes it again', async () => {
    expect((await rpc('confirm_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(9);
    expect((await rpc('confirm_dose', { p_dose_event_id: doseId })).error?.code).toBe('MDS02');
    expect((await supply()).remaining_units).toBe(9);
    expect((await rpc('withdraw_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(10);
    expect((await rpc('confirm_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(9);
  });

  it('5. a recount to 0 then Undo gives back that dose (D2); a confirm at 0 is still recorded', async () => {
    expect((await rpc('record_refill', { p_medication_id: medId, p_units: 0 })).error).toBeNull();
    expect((await rpc('withdraw_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(1);
    expect((await rpc('confirm_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(0);
    const card = await a.from('v_day_doses').select('card_state').eq('id', doseId).single();
    expect(card.data?.card_state).toBe('loggedRecently');
    expect((await rpc('withdraw_dose', { p_dose_event_id: doseId })).error).toBeNull();
    expect((await supply()).remaining_units).toBe(1);
  });

  it('6. the threshold accepts 7 and refuses 0', async () => {
    expect((await rpc('set_supply_threshold', { p_medication_id: medId, p_days: 7 })).error).toBeNull();
    expect((await supply()).refill_threshold_days).toBe(7);
    expect((await rpc('set_supply_threshold', { p_medication_id: medId, p_days: 0 })).error?.code).toBe('MDV01');
  });

  it('7. a second device of the same account hears a refill within 5 s', async () => {
    const signedIn = await second.auth.signInWithPassword({ phone: PHONE, password: PASSWORD });
    expect(signedIn.error).toBeNull();
    const inventory = await listenToInventory(second);
    await inventory.next(async () => {
      expect((await rpc('record_refill', { p_medication_id: medId, p_units: 30 })).error).toBeNull();
    });
  });

  it('8. the claim is server-only', async () => {
    const claim = await rpc('claim_low_stock_warning', { p_medication_id: medId });
    expect(claim.error?.code).toBe('42501');
  });
});
