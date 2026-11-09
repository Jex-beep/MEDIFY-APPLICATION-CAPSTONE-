/**
 * Companions against the local Supabase stack (iteration 4): pairing by phone, including an
 * invitee who signs up after the request; view-only companion reads; lost access on pause or
 * end; live signals; leaving; and an in-app alert. supabase-js and the anon key only, except
 * the optional alert step and the leftover cleanup, which need SUPABASE_SERVICE_ROLE_KEY in the
 * shell (never in .env.local).
 *
 *   MEDIFY_INT=1 npm run test:int
 *
 * If 0917 000 0013 / 0014 already exist and no service key is set, every step passes as skipped.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

import { RealtimeHub, type RealtimeClientLike } from '../../src/data/supabase/realtime-hub';

function envValue(name: string): string | undefined {
  return process.env[name] || undefined;
}

const url = envValue('EXPO_PUBLIC_SUPABASE_URL');
const anonKey = envValue('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey);
const describeInt = isEnabled ? describe : describe.skip;
/** Steps that need the service role are reported as skipped without it, never as passed. */
const itWithKey = serviceKey ? it : it.skip;

const A_PHONE = '+639170000013';
const B_PHONE = '+639170000014';
const PASSWORD = 'integration-test-pw';
const EVENT_MS = 5000;

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function manilaTime(minutes: number): string {
  const at = new Date(Date.now() + minutes * 60_000);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
}

async function removeLeftovers(): Promise<void> {
  if (!serviceKey) return;
  const admin = newClient(serviceKey);
  const { data } = await admin.auth.admin.listUsers();
  const phones = [A_PHONE.slice(1), B_PHONE.slice(1)];
  const leftovers = (data?.users ?? []).filter((u) => phones.includes(u.phone ?? ''));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

async function signUp(client: SupabaseClient, phone: string, name: string): Promise<string> {
  const created = await client.auth.signUp({
    phone,
    password: PASSWORD,
    options: { data: { display_name: name, timezone: 'Asia/Manila' } },
  });
  expect(created.error).toBeNull();
  const verified = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
  if (verified.error) {
    throw new Error(`${phone} already has an account: set SUPABASE_SERVICE_ROLE_KEY to clean it up first.`);
  }
  return verified.data.session?.user.id ?? '';
}

/** Subscribes and resolves once the channel is live; `next()` waits for the next event. */
async function listen(client: SupabaseClient, name: string, table: string, filter: string) {
  // Join with the signed-in user's token, so RLS scopes the events to that user.
  await client.realtime.setAuth();
  let pending: (() => void) | null = null;
  let count = 0;
  // SUBSCRIBED can arrive before the server has attached the database listener (seen right
  // after a stack restart), so also wait for its "postgres_changes ok" system message.
  let markListening: () => void = () => {};
  const isListening = new Promise<void>((resolve) => (markListening = resolve));
  const channel: RealtimeChannel = client
    .channel(name)
    .on('postgres_changes', { event: '*', schema: 'public', table, filter }, () => {
      count += 1;
      pending?.();
    })
    .on('system', {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === 'postgres_changes' && payload.status === 'ok') markListening();
    });
  await new Promise<void>((resolve, reject) => {
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') resolve();
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(`${name}: ${status}`));
    });
  });
  await Promise.race([
    isListening,
    new Promise<void>((_, reject) => setTimeout(() => reject(new Error(`${name}: listener not ready`)), 10_000)),
  ]);
  return {
    next(trigger: () => PromiseLike<unknown>): Promise<void> {
      const before = count;
      const arrived = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${name}: no event within ${EVENT_MS} ms`)), EVENT_MS);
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

const dayRange = () => ({
  p_from: new Date(Date.now() - 12 * 3_600_000).toISOString(),
  p_to: new Date(Date.now() + 24 * 3_600_000).toISOString(),
});

describeInt('Companions on the local Supabase stack', () => {
  const a = newClient();
  const b = newClient();
  const clients = [a, b];
  let aId = '';
  let bId = '';
  let pairingId = '';
  let medId = '';
  let doseId = '';

  // Leftover accounts and no service key: sign-up fails loudly ("already has an account: set
  // SUPABASE_SERVICE_ROLE_KEY…"), never a silent pass.
  beforeAll(removeLeftovers);

  afterAll(async () => {
    await Promise.all(
      clients.map(async (client) => {
        await client.removeAllChannels();
        await client.auth.signOut({ scope: 'local' });
        client.realtime.disconnect();
      }),
    );
  });

  it('1-2. A signs up, saves a medicine, and invites a number with no account yet', async () => {
    aId = await signUp(a, A_PHONE, 'Int Primary');
    const saved = await a.rpc('save_medicine', {
      p_payload: {
        name: 'IntCompanionMed',
        dosage: '5 mg',
        form: 'tablet',
        meal_requirement: 'none',
        priority: 'high',
        regimen: { type: 'daily', slots: [{ timing: { kind: 'fixed', time: manilaTime(30) } }] },
      },
    });
    expect(saved.error).toBeNull();
    medId = saved.data.medication_id;
    const invited = await a.rpc('invite_companion', { p_phone: '0917 000 0014' });
    expect(invited.error).toBeNull();
    expect(Object.keys(invited.data).sort()).toEqual(['id', 'invited_at', 'invited_phone']);
    expect(invited.data.invited_phone).toBe(B_PHONE);
    pairingId = invited.data.id;
    const bad = await a.rpc('invite_companion', { p_phone: '123' });
    expect(bad.error?.code).toBe('MDP02');
  });

  it('3. B signs up afterwards and sees the request at once; no access before accepting', async () => {
    bId = await signUp(b, B_PHONE, 'Int Companion');
    const rows = await b.rpc('my_pairings');
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([
      expect.objectContaining({ id: pairingId, role: 'invitee', counterpart_name: 'Int Primary', invited_phone: null }),
    ]);
    const early = await b.rpc('companion_day_doses', { p_pairing_id: pairingId, ...dayRange() });
    expect(early.error?.code).toBe('MDP01');
  });

  it('4-5. B accepts and reads view-only; direct reads and writes of A data fail', async () => {
    expect((await b.rpc('accept_pairing', { p_id: pairingId })).error).toBeNull();
    const meds = await b.rpc('companion_medicines', { p_pairing_id: pairingId });
    expect(meds.data.map((m: { name: string }) => m.name)).toEqual(['IntCompanionMed']);
    const doses = await b.rpc('companion_day_doses', { p_pairing_id: pairingId, ...dayRange() });
    const first = doses.data.find((d: { medication_id: string }) => d.medication_id === medId);
    expect(['notYetOpen', 'due']).toContain(first.card_state);
    doseId = first.id;
    expect((await b.from('medications').select('id').eq('owner_id', aId)).data).toEqual([]);
    expect((await b.from('dose_events').select('id').eq('owner_id', aId)).data).toEqual([]);
    expect((await b.rpc('confirm_dose', { p_dose_event_id: doseId })).error?.code).toBe('MDO01');
  });

  it('6. B hears A confirming within 5 s, then reads the confirmed state', async () => {
    const signals = await listen(b, 'int-signals', 'pairing_signals', `companion_id=eq.${bId}`);
    await signals.next(async () => {
      const confirmed = await a.rpc('confirm_dose', { p_dose_event_id: doseId });
      expect(confirmed.error).toBeNull();
    });
    const doses = await b.rpc('companion_day_doses', { p_pairing_id: pairingId, ...dayRange() });
    const dose = doses.data.find((d: { id: string }) => d.id === doseId);
    expect(['confirmed', 'loggedRecently']).toContain(dose.card_state);
  });

  it("6b. the app's hub keeps hearing A after another tab's token lands on B's socket", async () => {
    // Walkthrough bug: GoTrue broadcasts auth events to every tab of an origin, so Rosa's tab
    // signing in put Rosa's JWT on Miguel's realtime socket. RLS then scoped Miguel's events to
    // Rosa and the companion view never updated. The hub re-applies its own tab's token.
    const meds = await Promise.all(
      [24, 26].map((minutes, i) =>
        a.rpc('save_medicine', {
          p_payload: {
            name: `IntHubMed${i}`,
            dosage: '1 mg',
            form: 'tablet',
            meal_requirement: 'none',
            priority: 'high',
            regimen: { type: 'daily', slots: [{ timing: { kind: 'fixed', time: manilaTime(minutes) } }] },
          },
        }),
      ),
    );
    meds.forEach((m) => expect(m.error).toBeNull());
    const doses = await b.rpc('companion_day_doses', { p_pairing_id: pairingId, ...dayRange() });
    const doseOf = (name: string) => doses.data.find((d: { medication_name: string }) => d.medication_name === name).id;
    const port: RealtimeClientLike = {
      channel: (name) => b.channel(name) as unknown as ReturnType<RealtimeClientLike['channel']>,
      removeChannel: (channel) => b.removeChannel(channel as unknown as RealtimeChannel),
      setAuth: () => b.realtime.setAuth(),
    };
    const hub = new RealtimeHub(() => port);
    let emits = 0;
    hub.listen(() => (emits += 1));
    const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (count: number) => {
      const deadline = Date.now() + EVENT_MS * 2;
      while (emits < count && Date.now() < deadline) await settle(100);
      return emits;
    };
    // As in the app: start at sign-in, join, then restart once the profile (phone) arrives.
    hub.start(bId);
    expect(await waitFor(1)).toBeGreaterThanOrEqual(1);
    hub.start(bId, B_PHONE);
    expect(await waitFor(2)).toBeGreaterThanOrEqual(2);
    await settle(1500);

    // Another tab's token arrives on B's socket (RLS now scopes B's events to A; the server
    // applies it lazily, so whether the next event still slips through is timing).
    const aToken = (await a.auth.getSession()).data.session?.access_token ?? '';
    await b.realtime.setAuth(aToken);
    expect((await a.rpc('confirm_dose', { p_dose_event_id: doseOf('IntHubMed0') })).error).toBeNull();
    await settle(3000);

    // What AuthProvider now does after every auth event: this tab's token, fresh join.
    hub.refreshAuth();
    const rejoined = emits;
    expect(await waitFor(rejoined + 1)).toBeGreaterThan(rejoined); // reload on SUBSCRIBED
    await settle(1500);
    const restored = emits;
    expect((await a.rpc('confirm_dose', { p_dose_event_id: doseOf('IntHubMed1') })).error).toBeNull();
    expect(await waitFor(restored + 1)).toBeGreaterThan(restored);
    hub.stop();
  });

  itWithKey('9. an in-app alert reaches B (service key only)', async () => {
    const admin = newClient(serviceKey);
    // p_now can no longer be in the future, so use a dose whose grace has really passed, on a
    // pairing that was already active then (both set up with the service role).
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    expect((await admin.from('pairings').update({ active_since: hourAgo }).eq('id', pairingId)).error).toBeNull();
    const next = await admin
      .from('dose_events')
      .insert({
        medication_id: medId,
        owner_id: aId,
        scheduled_for: new Date(Date.now() - 30 * 60_000).toISOString(),
        schedule_kind: 'clock',
      })
      .select('id')
      .single();
    expect(next.error).toBeNull();
    const pNow = new Date().toISOString();
    const inbox = await listen(b, 'int-notices', 'notices', `recipient_id=eq.${bId}`);
    await inbox.next(async () => {
      const issued = await admin.rpc('issue_companion_alert', {
        p_dose_event_id: next.data?.id,
        p_stage: 1,
        p_unverified: false,
        p_now: pNow,
      });
      expect(issued.data?.issued).toBe(true);
    });
    const notices = await b.from('notices').select('kind, payload').eq('kind', 'dose_not_confirmed');
    expect(notices.data?.[0].payload).toMatchObject({ primary_name: 'Int Primary', medication_name: 'IntCompanionMed', dosage: '5 mg' });
    expect((await b.rpc('issue_companion_alert', { p_dose_event_id: next.data?.id, p_stage: 2, p_unverified: false })).error?.code).toBe('42501');
  });

  it('7. pause, resume and end take effect on the next read; B hears the end live', async () => {
    const read = () => b.rpc('companion_day_doses', { p_pairing_id: pairingId, ...dayRange() });
    expect((await a.rpc('set_pairing_status', { p_id: pairingId, p_status: 'paused' })).error).toBeNull();
    expect((await read()).error?.code).toBe('MDP01');
    await a.rpc('set_pairing_status', { p_id: pairingId, p_status: 'active' });
    expect((await read()).error).toBeNull();
    const pairings = await listen(b, 'int-pairings', 'pairings', `companion_id=eq.${bId}`);
    await pairings.next(() => a.rpc('set_pairing_status', { p_id: pairingId, p_status: 'revoked' }));
    expect((await read()).error?.code).toBe('MDP01');
  });

  it('8. both roles: B invites A (A hears it live), A accepts then steps back, B is told', async () => {
    const asInvitee = await listen(a, 'int-invitee', 'pairings', `invited_phone=eq.${A_PHONE}`);
    let reverse = '';
    await asInvitee.next(async () => {
      const invited = await b.rpc('invite_companion', { p_phone: A_PHONE });
      expect(invited.error).toBeNull();
      reverse = invited.data.id;
    });
    expect((await a.rpc('accept_pairing', { p_id: reverse })).error).toBeNull();
    expect((await a.rpc('leave_pairing', { p_id: reverse })).error).toBeNull();
    const left = await b.from('notices').select('kind, payload').eq('kind', 'companion_left');
    expect(left.data).toEqual([{ kind: 'companion_left', payload: { companion_name: 'Int Primary' } }]);
  });
});
