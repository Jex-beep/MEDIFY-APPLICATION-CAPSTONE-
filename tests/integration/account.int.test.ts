/**
 * My Account, the deletion purge and the administrator against the local Supabase stack
 * (iteration 7): details, a password change GoTrue checks, deactivation, a deletion request that
 * needs a fresh password sign-in, the purge with its FR-06 notice, admin deactivation (ban),
 * and the anon refusal of every new RPC.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... MEDIFY_INT=1 npm run test:int
 *
 * Needs the seed (administrator 0917 000 0009) and the service key, to clean up 0018 / 0019 and
 * to bring the purge date forward; without the key the suite is skipped (its name says why).
 * The key is read from the shell only, never from .env.local.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SupabaseAccountRepository } from '../../src/data/account/supabase-account-repository';
import { authErrorCode } from '../../src/data/auth/auth-errors';
import { SupabaseAuthRepository } from '../../src/data/auth/supabase-auth-repository';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey && serviceKey);
const describeInt = isEnabled ? describe : describe.skip;
const SUITE = serviceKey
  ? 'My Account and the administrator on the local Supabase stack'
  : 'My Account and the administrator on the local Supabase stack (skipped: set SUPABASE_SERVICE_ROLE_KEY)';

const A_PHONE = '+639170000018';
const B_PHONE = '+639170000019';
const ADMIN_PHONE = '+639170000009';
const PASSWORD = 'integration-test-pw';
const NEW_PASSWORD = 'integration-test-pw2';
const DAY_MS = 86_400_000;

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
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

async function signIn(phone: string, password: string): Promise<{ client: SupabaseClient; error: unknown }> {
  const client = newClient();
  const { error } = await client.auth.signInWithPassword({ phone, password });
  return { client, error };
}

const amrMethods = (token: string): string[] => {
  const part = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = part + '='.repeat((4 - (part.length % 4)) % 4);
  const claims = JSON.parse(atob(padded)) as { amr?: { method: string }[] };
  return (claims.amr ?? []).map((m) => m.method);
};

const manilaToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );

describeInt(SUITE, () => {
  const a = newClient();
  const b = newClient();
  // describe.skip still runs this body: only make the service client when there is a key.
  const service = serviceKey ? newClient(serviceKey) : a;
  let aId = '';
  let bId = '';
  let a2: SupabaseClient = a;

  const noticesOf = async (client: SupabaseClient, kind: string) => {
    const res = await client.from('notices').select('kind, pairing_id, payload').eq('kind', kind);
    expect(res.error).toBeNull();
    return res.data ?? [];
  };

  beforeAll(removeLeftovers);
  afterAll(removeLeftovers);

  it('1. A and B sign up; A invites B and B accepts', async () => {
    aId = await signUp(a, A_PHONE, 'IntAcc A');
    bId = await signUp(b, B_PHONE, 'IntAcc B');
    // As the app does after the code (it-7 review): A's code-only session becomes a password one.
    const before = (await a.auth.getSession()).data.session?.access_token ?? '';
    expect(amrMethods(before)).toEqual(['otp']);
    expect(await new SupabaseAuthRepository(a).replaceCodeSession(A_PHONE, PASSWORD)).toBe(true);
    const after = (await a.auth.getSession()).data.session?.access_token ?? '';
    expect(amrMethods(after)).toContain('password');
    // it-8 D1: the app reads the profile timezone the server schedules in.
    expect((await new SupabaseAuthRepository(a).getProfile())?.timezone).toBe('Asia/Manila');
    const refused = await a.auth.updateUser({ password: NEW_PASSWORD, current_password: 'wrong-current' });
    expect(refused.error?.code).toBe('current_password_invalid');
    const invited = await a.rpc('invite_companion', { p_phone: '0917 000 0019' });
    expect(invited.error).toBeNull();
    expect((await b.rpc('accept_pairing', { p_id: invited.data.id })).error).toBeNull();
  });

  it('2. A saves details through update_my_profile; a bad email is MDV01', async () => {
    const saved = await a.rpc('update_my_profile', { p_display_name: ' IntAcc A ', p_email: 'IntA@Example.com' });
    expect(saved.error).toBeNull();
    expect(saved.data).toEqual({ display_name: 'IntAcc A', email: 'inta@example.com' });
    const row = await a.from('profiles').select('display_name, email').eq('id', aId).single();
    expect(row.data).toEqual({ display_name: 'IntAcc A', email: 'inta@example.com' });
    expect((await a.rpc('update_my_profile', { p_display_name: 'IntAcc A', p_email: 'x@y' })).error?.code).toBe('MDV01');
    // C47: no direct profile writes any more.
    await a.from('profiles').update({ display_name: 'Hacked' }).eq('id', aId);
    expect((await a.from('profiles').select('display_name').eq('id', aId).single()).data?.display_name).toBe('IntAcc A');
  });

  it('3. a password change needs the right current password (GoTrue checks it)', async () => {
    const repo = new SupabaseAccountRepository(a, () => newClient());
    const wrong = await repo.changePassword({ currentPassword: 'not-the-password', newPassword: NEW_PASSWORD });
    expect(wrong.ok || wrong.error.code).toBe('WRONG_PASSWORD');
    expect((await signIn(A_PHONE, PASSWORD)).error).toBeNull();
    expect(await repo.changePassword({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).toEqual({ ok: true, data: null });
    expect((await signIn(A_PHONE, NEW_PASSWORD)).error).toBeNull();
    expect(authErrorCode((await signIn(A_PHONE, PASSWORD)).error)).toBe('INVALID_CREDENTIALS');
  });

  it('4. A deactivates: B is told; A reactivates: B is told again', async () => {
    expect((await a.rpc('deactivate_my_account')).error).toBeNull();
    expect(await noticesOf(b, 'primary_suspended')).toEqual([
      expect.objectContaining({ payload: expect.objectContaining({ primary_name: 'IntAcc A', reason: 'deactivated' }) }),
    ]);
    const { client } = await signIn(A_PHONE, NEW_PASSWORD);
    const status = await client.from('account_status').select('state').eq('account_id', aId).single();
    expect(status.data?.state).toBe('deactivated');
    expect((await client.rpc('reactivate_my_account')).error).toBeNull();
    expect(await noticesOf(b, 'primary_resumed')).toHaveLength(1);
  });

  it('5. a deletion request needs a fresh password sign-in; then every session ends', async () => {
    // B kept the code-only session from sign-up (amr "otp"): refused.
    expect((await b.rpc('request_my_deletion')).error?.code).toBe('MDA05');
    const rpcSpy = jest.spyOn(a, 'rpc');
    const repo = new SupabaseAccountRepository(a, () => newClient());
    const result = await repo.requestDeletion(NEW_PASSWORD);
    expect(result.ok).toBe(true);
    const due = result.ok ? result.data.deletionDueAt : null;
    expect(Math.abs((due?.getTime() ?? 0) - (Date.now() + 30 * DAY_MS))).toBeLessThan(60_000);
    // The RPC went through the throwaway client, never the main one, and never with the password.
    expect(rpcSpy).not.toHaveBeenCalled();
    rpcSpy.mockRestore();
    expect(await noticesOf(b, 'primary_suspended')).toEqual(
      expect.arrayContaining([expect.objectContaining({ payload: expect.objectContaining({ reason: 'deletion_requested' }) })]),
    );
    expect((await a.auth.refreshSession()).error).not.toBeNull();
  });

  it('6. A signs in and cancels the deletion', async () => {
    const { client, error } = await signIn(A_PHONE, NEW_PASSWORD);
    expect(error).toBeNull();
    a2 = client;
    const cancelled = await a2.rpc('cancel_my_deletion');
    expect(cancelled.error).toBeNull();
    expect(cancelled.data).toMatchObject({ state: 'active', deletion_due_at: null });
  });

  it('7. the purge erases A, tells B with no pairing, and a second purge is "gone"', async () => {
    const repo = new SupabaseAccountRepository(a2, () => newClient());
    expect((await repo.requestDeletion(NEW_PASSWORD)).ok).toBe(true);
    const moved = await service
      .from('account_status')
      .update({ deletion_due_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('account_id', aId);
    expect(moved.error).toBeNull();
    const purged = await service.rpc('purge_account', { p_account: aId });
    expect(purged.error).toBeNull();
    expect(purged.data).toEqual({ purged: true, notified: 1 });
    expect(authErrorCode((await signIn(A_PHONE, NEW_PASSWORD)).error)).toBe('INVALID_CREDENTIALS');
    expect(await noticesOf(b, 'primary_deleted')).toEqual([
      { kind: 'primary_deleted', pairing_id: null, payload: { primary_name: 'IntAcc A' } },
    ]);
    const pairings = await b.rpc('my_pairings');
    expect(pairings.error).toBeNull();
    expect(JSON.stringify(pairings.data)).not.toContain('IntAcc A');
    expect((await service.rpc('purge_account', { p_account: aId })).data).toEqual({ purged: false, reason: 'gone' });
  });

  it('8. the administrator lists masked numbers, deactivates B (banned), and reactivates', async () => {
    const { client: admin, error } = await signIn(ADMIN_PHONE, 'medify-demo');
    expect(error).toBeNull();
    const list = await admin.rpc('admin_list_accounts', {
      p_search: 'Rosa', p_state: null, p_registered_from: null, p_limit: 25, p_offset: 0,
    });
    expect(list.error).toBeNull();
    expect(list.data.rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ display_name: 'Rosa Dela Cruz', phone_masked: '0917 *** 0001' })]),
    );
    expect(JSON.stringify(list.data)).not.toContain('9170000001');

    expect((await admin.rpc('admin_set_account_state', { p_account: bId, p_action: 'deactivate' })).error).toBeNull();
    const banned = await signIn(B_PHONE, PASSWORD);
    expect(authErrorCode(banned.error)).toBe('ADMIN_DEACTIVATED');
    const today = manilaToday();
    const audit = await admin.rpc('admin_audit_log', {
      p_from: today, p_to: today, p_admin_id: null, p_action: 'deactivate_account', p_limit: 25, p_offset: 0,
    });
    expect(audit.error).toBeNull();
    expect(audit.data.rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ admin_name: 'Jo Dela Cruz', account_name: 'IntAcc B' })]),
    );

    expect((await admin.rpc('admin_set_account_state', { p_account: bId, p_action: 'reactivate' })).error).toBeNull();
    const back = await signIn(B_PHONE, PASSWORD);
    expect(back.error).toBeNull();
    const refused = await back.client.rpc('admin_list_accounts', {
      p_search: null, p_state: null, p_registered_from: null, p_limit: 25, p_offset: 0,
    });
    expect(refused.error?.code).toBe('42501');
    const meds = await admin.from('medications').select('id').eq('owner_id', 'a0000000-0000-4000-8000-000000000001');
    expect(meds.data ?? []).toEqual([]);
  });

  it('9. anon can call none of the new RPCs', async () => {
    const anon = newClient();
    const calls: [string, Record<string, unknown>][] = [
      ['update_my_profile', { p_display_name: 'x', p_email: null }],
      ['deactivate_my_account', {}],
      ['request_my_deletion', {}],
      ['admin_list_accounts', { p_search: null, p_state: null, p_registered_from: null, p_limit: 25, p_offset: 0 }],
      ['admin_set_account_state', { p_account: bId, p_action: 'deactivate' }],
      ['admin_audit_log', { p_from: '2026-01-01', p_to: '2026-01-02', p_admin_id: null, p_action: null, p_limit: 25, p_offset: 0 }],
      ['find_due_account_purges', {}],
      ['purge_account', { p_account: bId }],
      ['has_fresh_password_auth', {}],
      ['is_admin', { p_account: bId }],
    ];
    for (const [fn, args] of calls) {
      const res = await anon.rpc(fn, args);
      expect([fn, res.error === null]).toEqual([fn, false]);
      expect(res.data).toBeNull();
    }
  });
});
