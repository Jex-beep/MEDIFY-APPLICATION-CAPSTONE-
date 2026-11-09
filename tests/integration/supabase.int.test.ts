/**
 * Integration test against the local Supabase stack (plan Step 8): real GoTrue sign-up with the
 * test OTP, the RPCs, RLS and realtime, through supabase-js and the anon key only.
 *
 *   MEDIFY_INT=1 npm run test:int
 *
 * Skips unless MEDIFY_INT=1 and the URL / anon key are set (env or .env.local). Leftover test
 * accounts are deleted first only when SUPABASE_SERVICE_ROLE_KEY is in the environment.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// jest.integration.config.js fills these from .env.local when they are not exported. Read
// through a variable name, so no build step can inline them at transform time.
function envValue(name: string): string | undefined {
  return process.env[name] || undefined;
}

const URL_KEY = 'EXPO_PUBLIC_SUPABASE_URL';
const ANON_KEY = 'EXPO_PUBLIC_SUPABASE_ANON_KEY';
const url = envValue(URL_KEY);
const anonKey = envValue(ANON_KEY);
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey);
const describeInt = isEnabled ? describe : describe.skip;

const PHONE = '+639170000010';
const PASSWORD = 'integration-test-pw';
const ROSA = { phone: '+639170000001', password: 'medify-demo' };

function newClient(): SupabaseClient {
  return createClient(url ?? '', anonKey ?? '', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** "HH:mm" in Manila, `minutes` from now. */
function manilaTime(minutes: number): string {
  const at = new Date(Date.now() + minutes * 60_000);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
}

function dailyPayload(name: string, time: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    name,
    dosage: '5 mg',
    form: 'tablet',
    meal_requirement: 'none',
    priority: 'high',
    regimen: { type: 'daily', slots: [{ timing: { kind: 'fixed', time } }] },
  };
}

async function firstDose(client: SupabaseClient, medicationId: string) {
  const { data, error } = await client
    .from('v_day_doses')
    .select('id, card_state, owner_id')
    .eq('medication_id', medicationId)
    .order('scheduled_for')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function removeLeftovers(): Promise<void> {
  if (!serviceKey) return;
  const admin = createClient(url ?? '', serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await admin.auth.admin.listUsers();
  const leftovers = (data?.users ?? []).filter((u) => u.phone === PHONE.slice(1));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

describeInt('Medify on the local Supabase stack', () => {
  const user = newClient();
  let userId = '';

  const clients: SupabaseClient[] = [user];

  beforeAll(async () => {
    await removeLeftovers();
  });

  afterAll(async () => {
    // Close every realtime socket and session, so Jest can exit on its own.
    await Promise.all(
      clients.map(async (client) => {
        await client.removeAllChannels();
        await client.auth.signOut({ scope: 'local' });
        client.realtime.disconnect();
      }),
    );
  });

  it('signs up with a phone, rejects a wrong code and accepts the test OTP', async () => {
    const signUp = await user.auth.signUp({
      phone: PHONE,
      password: PASSWORD,
      options: { data: { display_name: 'Integration Test', timezone: 'Asia/Manila' } },
    });
    expect(signUp.error).toBeNull();
    const wrong = await user.auth.verifyOtp({ phone: PHONE, token: '000000', type: 'sms' });
    expect(wrong.error).not.toBeNull();
    const right = await user.auth.verifyOtp({ phone: PHONE, token: '123456', type: 'sms' });
    if (right.error && !serviceKey) {
      // The number already had an account (anti-enumeration answers sign-up with success).
      throw new Error('Test number already registered: set SUPABASE_SERVICE_ROLE_KEY to clean it up first.');
    }
    expect(right.error).toBeNull();
    userId = right.data.session?.user.id ?? '';
    const profile = await user.from('profiles').select('contact_number').eq('id', userId).single();
    const status = await user.from('account_status').select('state').eq('account_id', userId).single();
    expect(profile.data?.contact_number).toBe(PHONE.slice(1));
    expect(status.data?.state).toBe('active');
  });

  it('runs confirm, re-confirm, Undo and skip through the server rules', async () => {
    const saved = await user.rpc('save_medicine', { p_payload: dailyPayload('IntMed', manilaTime(30)) });
    expect(saved.error).toBeNull();
    const medicationId = saved.data.medication_id as string;
    const dose = await firstDose(user, medicationId);
    expect(dose?.card_state).toBe('due');
    const id = dose?.id as string;

    expect((await user.rpc('confirm_dose', { p_dose_event_id: id })).error).toBeNull();
    expect((await firstDose(user, medicationId))?.card_state).toBe('loggedRecently');
    expect((await user.rpc('confirm_dose', { p_dose_event_id: id })).error?.code).toBe('MDS02');
    expect((await user.rpc('withdraw_dose', { p_dose_event_id: id })).error).toBeNull();
    expect((await firstDose(user, medicationId))?.card_state).toBe('due');
    expect((await user.rpc('skip_dose', { p_dose_event_id: id })).error).toBeNull();
    expect((await firstDose(user, medicationId))?.card_state).toBe('skipped');
  });

  it('tells a second device about a change within 5 s', async () => {
    const other = newClient();
    clients.push(other);
    const signedIn = await other.auth.signInWithPassword({ phone: PHONE, password: PASSWORD });
    await other.realtime.setAuth(signedIn.data.session?.access_token ?? null);

    // The server attaches its database listener a moment after SUBSCRIBED, so a single write
    // right after it can be missed (the earlier fixed 1 s sleep raced this). Instead, write a
    // tagged change every WRITE_EVERY_MS until one arrives, and measure the latency of the
    // write that was delivered: that latency is what must stay under 5 s.
    const WRITE_EVERY_MS = 750;
    const DEADLINE_MS = 15_000;
    const statuses: string[] = [];
    const writtenAt = new Map<string, number>();
    let delivered: { name: string; latencyMs: number } | null = null;
    let subscribedResolve: () => void = () => {};
    const subscribed = new Promise<void>((resolve) => (subscribedResolve = resolve));
    other
      .channel(`int-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'medications', filter: `owner_id=eq.${userId}` }, (payload) => {
        const name = String((payload.new as { name?: unknown }).name ?? '');
        const at = writtenAt.get(name);
        if (at !== undefined && !delivered) delivered = { name, latencyMs: Date.now() - at };
      })
      .subscribe((status) => {
        statuses.push(status);
        if (status === 'SUBSCRIBED') subscribedResolve();
      });
    await subscribed;

    const startedAt = Date.now();
    for (let n = 1; !delivered && Date.now() - startedAt < DEADLINE_MS; n += 1) {
      const name = `IntRealtime-${n}`;
      writtenAt.set(name, Date.now());
      await user.rpc('save_medicine', { p_payload: dailyPayload(name, manilaTime(30)) });
      const waitUntil = Date.now() + WRITE_EVERY_MS;
      while (!delivered && Date.now() < waitUntil) await new Promise((r) => setTimeout(r, 50));
    }

    const detail = `channel statuses ${statuses.join(' > ')}; ${writtenAt.size} write(s) sent`;
    expect({ delivered: delivered !== null, detail }).toEqual({ delivered: true, detail });
    const { latencyMs, name } = delivered as unknown as { name: string; latencyMs: number };
    expect({ name, latencyMs, withinFiveSeconds: latencyMs < 5000 }).toMatchObject({ withinFiveSeconds: true });
  });

  it("does not let Rosa read this account's doses", async () => {
    const rosa = newClient();
    clients.push(rosa);
    const signedIn = await rosa.auth.signInWithPassword(ROSA);
    expect(signedIn.error).toBeNull();
    const { data } = await rosa.from('v_day_doses').select('id').eq('owner_id', userId);
    expect(data).toEqual([]);
    await rosa.auth.signOut({ scope: 'local' });
  });

  it('stop removes the coming dose and start brings it back', async () => {
    const saved = await user.rpc('save_medicine', { p_payload: dailyPayload('IntStop', manilaTime(30)) });
    const medicationId = saved.data.medication_id as string;
    expect(await firstDose(user, medicationId)).not.toBeNull();
    expect((await user.rpc('stop_medicine', { p_medication_id: medicationId })).error).toBeNull();
    expect(await firstDose(user, medicationId)).toBeNull();
    expect((await user.rpc('start_medicine', { p_medication_id: medicationId })).error).toBeNull();
    expect((await firstDose(user, medicationId))?.card_state).toBe('due');
  });

  it('cannot read anything after signing out', async () => {
    await user.auth.signOut({ scope: 'local' });
    const { data, error } = await user.from('v_day_doses').select('id');
    expect(error !== null || (data ?? []).length === 0).toBe(true);
    await removeLeftovers();
  });
});

if (!isEnabled) {
  test.skip('integration tests skipped: set MEDIFY_INT=1 with the local stack running', () => {});
}
