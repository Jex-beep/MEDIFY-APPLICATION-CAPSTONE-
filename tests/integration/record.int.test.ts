/**
 * Record against the local Supabase stack (iteration 6): the context, a summary that counts
 * decided doses only, history search / filter / paging, validation, a report built from the
 * real answers, a companion's view-only read, and the anon refusal.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... MEDIFY_INT=1 npm run test:int
 *
 * Past doses can only be written with the service key, so without it this suite is skipped
 * (its name says why). The key is read from the shell only, never from .env.local.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { contextFromRow, historyPageFromRow, summaryFromRow } from '../../src/data/supabase/record-row-mapper';
import { recordFileName } from '../../src/domain/record-file-name';
import { buildReportModel } from '../../src/domain/record-report';
import { renderReportHtml } from '../../src/domain/record-report-html';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey && serviceKey);
const describeInt = isEnabled ? describe : describe.skip;
const SUITE = serviceKey ? 'Record on the local Supabase stack' : 'Record on the local Supabase stack (skipped: set SUPABASE_SERVICE_ROLE_KEY)';

const A_PHONE = '+639170000016';
const B_PHONE = '+639170000017';
const PASSWORD = 'integration-test-pw';
const MED_NAME = 'IntRec <b>x</b>';
const HOUR = 3_600_000;

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function manila(at: Date, part: 'date' | 'time'): string {
  const options: Intl.DateTimeFormatOptions =
    part === 'date'
      ? { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }
      : { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hour12: false };
  return new Intl.DateTimeFormat(part === 'date' ? 'en-CA' : 'en-GB', options).format(at);
}

function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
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
  expect(verified.error).toBeNull();
  return verified.data.user?.id ?? '';
}

describeInt(SUITE, () => {
  const a = newClient();
  const b = newClient();
  // describe.skip still runs this body: only make the admin client when there is a key.
  const admin = serviceKey ? newClient(serviceKey) : a;
  const today = manila(new Date(), 'date');
  const from = shiftDay(today, -6);
  let aId = '';
  let medId = '';
  let dueId = '';
  let pairingId = '';

  const summary = async (client = a, pairing: string | null = null) => {
    const res = await client.rpc('record_summary', { p_from: from, p_to: today, p_pairing_id: pairing });
    expect(res.error).toBeNull();
    return res.data as { totals: Record<string, number>; generated_local: string };
  };
  const history = (args: Record<string, unknown>) =>
    a.rpc('record_history', {
      p_from: from, p_to: today, p_medication_id: null, p_outcome: null, p_search: null,
      p_sort: 'date_desc', p_limit: 25, p_offset: 0, p_pairing_id: null, ...args,
    });

  beforeAll(removeLeftovers);
  afterAll(async () => {
    await Promise.all([a, b].map((c) => c.auth.signOut({ scope: 'local' })));
    await removeLeftovers();
  });

  it('1-2. A saves a daily medicine; the context gives the Manila today and the first day', async () => {
    aId = await signUp(a, A_PHONE, 'Int Record A');
    const due = new Date(Date.now() + 30 * 60_000);
    const saved = await a.rpc('save_medicine', {
      p_payload: {
        name: MED_NAME, dosage: '5 mg', form: 'tablet', meal_requirement: 'none', priority: 'high',
        regimen: { type: 'daily', slots: [{ timing: { kind: 'fixed', time: manila(due, 'time') } }] },
      },
    });
    expect(saved.error).toBeNull();
    medId = saved.data.medication_id;
    const first = await a.from('dose_events').select('id, scheduled_for').eq('medication_id', medId)
      .order('scheduled_for').limit(1).single();
    dueId = first.data?.id;
    const context = await a.rpc('record_context');
    expect(context.error).toBeNull();
    expect(context.data.local_today).toBe(today);
    expect(context.data.earliest_day).toBe(manila(new Date(first.data?.scheduled_for), 'date'));
    expect(contextFromRow(context.data)?.medicines.map((m) => m.name)).toEqual([MED_NAME]);
  });

  it('3. decided past doses count; the open one does not', async () => {
    expect((await summary()).totals).toEqual({ on_time: 0, late: 0, skipped: 0, not_confirmed: 0 });
    const at = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
    // One insert of several rows: PostgREST sends every column for every row, so each is set.
    const inserted = await admin.from('dose_events').insert([
      { medication_id: medId, owner_id: aId, scheduled_for: at(2), schedule_kind: 'clock', status: 'confirmed', confirmed_late: false, confirmed_at: at(2) },
      { medication_id: medId, owner_id: aId, scheduled_for: at(3), schedule_kind: 'clock', status: 'confirmed', confirmed_late: true, confirmed_at: at(2.5) },
      { medication_id: medId, owner_id: aId, scheduled_for: at(4), schedule_kind: 'clock', status: 'missed', confirmed_late: false, confirmed_at: null },
    ]);
    expect(inserted.error).toBeNull();
    expect((await summary()).totals).toEqual({ on_time: 1, late: 1, skipped: 0, not_confirmed: 1 });
  });

  it('4. confirming the due dose adds one on time', async () => {
    expect((await a.rpc('confirm_dose', { p_dose_event_id: dueId })).error).toBeNull();
    expect((await summary()).totals.on_time).toBe(2);
  });

  it('5. history: search, filter and paging', async () => {
    const all = await history({ p_search: 'intrec' });
    expect(all.error).toBeNull();
    expect(all.data.total).toBe(4);
    expect((await history({ p_search: '%' })).data.total).toBe(0);
    const missed = await history({ p_outcome: 'not_confirmed' });
    expect(missed.data.total).toBe(1);
    const p1 = await history({ p_limit: 2, p_offset: 0 });
    const p2 = await history({ p_limit: 2, p_offset: 2 });
    const ids = [...p1.data.rows, ...p2.data.rows].map((r: { id: string }) => r.id);
    expect(new Set(ids).size).toBe(4);
    expect(historyPageFromRow(p1.data)?.rows).toHaveLength(2);
  });

  it('6. validation gives MDV01', async () => {
    expect((await a.rpc('record_summary', { p_from: today, p_to: from })).error?.code).toBe('MDV01');
    expect((await history({ p_limit: 101 })).error?.code).toBe('MDV01');
  });

  it('7. the report is built from the real answers, with names escaped', async () => {
    const context = contextFromRow((await a.rpc('record_context')).data);
    const s = summaryFromRow(await summary());
    const missed = historyPageFromRow((await history({ p_outcome: 'not_confirmed', p_sort: 'date_asc' })).data);
    expect(context && s && missed).toBeTruthy();
    if (!context || !s || !missed) return;
    const html = renderReportHtml(buildReportModel({
      context, summary: s, notConfirmed: missed.rows, notConfirmedTotal: missed.total,
      options: { includeNotConfirmed: true, includePeriods: true },
      fileName: recordFileName({
        range: { from: s.from, to: s.to }, displayName: context.displayName,
        generatedLocal: s.generatedLocal, seconds: 7, fallbackNow: new Date(),
      }),
    }));
    expect(html).toContain('Int Record A');
    expect(html).toMatch(/<title>Medify-record-Int-Record-A-[A-Za-z0-9-]+-\d{8}-\d{4}07<\/title>/);
    expect(html).toContain('50%');
    expect(html).toContain('IntRec &lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });

  it("8. B, A's companion, reads the same record until A pauses; B's trend is B's own", async () => {
    await signUp(b, B_PHONE, 'Int Record B');
    expect((await a.rpc('invite_companion', { p_phone: '0917 000 0017' })).error).toBeNull();
    const rows = await b.rpc('my_pairings');
    pairingId = (rows.data as { id: string; role: string }[]).find((p) => p.role === 'invitee')?.id ?? '';
    expect((await b.rpc('accept_pairing', { p_id: pairingId })).error).toBeNull();
    const strip = (x: { generated_local: string }) => ({ ...x, generated_local: '' });
    expect(strip(await summary(b, pairingId))).toEqual(strip(await summary()));
    const trend = await b.rpc('record_trend', { p_from: from, p_to: today, p_bucket: 'week' });
    expect(trend.data).toEqual([]);
    expect((await a.rpc('set_pairing_status', { p_id: pairingId, p_status: 'paused' })).error).toBeNull();
    const refused = await b.rpc('record_summary', { p_from: from, p_to: today, p_pairing_id: pairingId });
    expect(refused.error?.code).toBe('MDP01');
  });

  it('9. the anon key cannot call the record RPCs', async () => {
    const anon = newClient();
    const res = await anon.rpc('record_summary', { p_from: from, p_to: today });
    expect(res.error).not.toBeNull();
    expect(['42501', 'PGRST202']).toContain(res.error?.code);
  });
});
