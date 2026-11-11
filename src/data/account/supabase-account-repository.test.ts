import type { SupabaseClient } from '@supabase/supabase-js';

import { SupabaseAccountRepository } from './supabase-account-repository';

const PASSWORD = 'secret-pass-123';
const USER = { id: 'user-1', phone: '639170000018' };

type RpcCall = { client: 'main' | 'reauth'; fn: string; args: unknown };

interface FakeOptions {
  signIn?: { data: unknown; error: unknown } | Error;
  reauthRpc?: { data: unknown; error: unknown; status: number } | Error;
  mainRpc?: { data: unknown; error: unknown; status: number };
  updateUser?: { error: unknown };
  session?: unknown;
}

function setup(options: FakeOptions = {}) {
  const rpcCalls: RpcCall[] = [];
  const updateCalls: unknown[] = [];
  const signInCalls: unknown[] = [];
  const signOuts: unknown[] = [];
  const rpc = (client: RpcCall['client'], answer: FakeOptions['mainRpc'] | Error | undefined) =>
    async (fn: string, args?: unknown) => {
      rpcCalls.push({ client, fn, args });
      if (answer instanceof Error) throw answer;
      return answer ?? { data: null, error: null, status: 200 };
    };
  const main = {
    auth: {
      getSession: async () => ({ data: { session: options.session === undefined ? { user: USER } : options.session } }),
      updateUser: async (attrs: unknown) => {
        updateCalls.push(attrs);
        return options.updateUser ?? { error: null };
      },
    },
    rpc: rpc('main', options.mainRpc),
  };
  const reauth = {
    auth: {
      signInWithPassword: async (input: unknown) => {
        signInCalls.push(input);
        if (options.signIn instanceof Error) throw options.signIn;
        return options.signIn ?? { data: { session: { user: { id: USER.id } } }, error: null };
      },
      signOut: async (opts: unknown) => {
        signOuts.push(opts);
        return { error: null };
      },
    },
    rpc: rpc('reauth', options.reauthRpc),
  };
  const repo = new SupabaseAccountRepository(
    main as unknown as SupabaseClient,
    () => reauth as unknown as SupabaseClient,
  );
  return { repo, rpcCalls, updateCalls, signInCalls, signOuts };
}

const due = '2026-12-15T02:00:00+00:00';
const okRow = { data: { state: 'deletion_requested', deletion_due_at: due }, error: null, status: 200 };

describe('SupabaseAccountRepository.requestDeletion (it-7 D4)', () => {
  it('signs in again on the throwaway client, calls the RPC there, and signs it out', async () => {
    const t = setup({ reauthRpc: okRow });
    const result = await t.repo.requestDeletion(PASSWORD);
    expect(result).toEqual({ ok: true, data: { deletionDueAt: new Date(due) } });
    expect(t.signInCalls).toEqual([{ phone: USER.phone, password: PASSWORD }]);
    expect(t.rpcCalls).toEqual([{ client: 'reauth', fn: 'request_my_deletion', args: undefined }]);
    expect(t.signOuts).toEqual([{ scope: 'local' }]);
  });

  it('a wrong password is WRONG_PASSWORD and no RPC is called', async () => {
    const t = setup({ signIn: { data: { session: null }, error: { code: 'invalid_credentials', status: 400 } } });
    const result = await t.repo.requestDeletion('wrong');
    expect(result.ok || result.error.code).toBe('WRONG_PASSWORD');
    expect(t.rpcCalls).toEqual([]);
    expect(t.signOuts).toHaveLength(1);
  });

  it('a re-auth session for another user id is WRONG_PASSWORD', async () => {
    const t = setup({ signIn: { data: { session: { user: { id: 'someone-else' } } }, error: null } });
    const result = await t.repo.requestDeletion(PASSWORD);
    expect(result.ok || result.error.code).toBe('WRONG_PASSWORD');
    expect(t.rpcCalls).toEqual([]);
  });

  it('MDA05 is REAUTH_REQUIRED, and the client is still signed out', async () => {
    const t = setup({ reauthRpc: { data: null, error: { code: 'MDA05', message: 'x' }, status: 400 } });
    const result = await t.repo.requestDeletion(PASSWORD);
    expect(result.ok || result.error).toEqual({
      code: 'REAUTH_REQUIRED',
      message: 'Please enter your password again to confirm.',
    });
    expect(t.signOuts).toHaveLength(1);
  });

  it('a network failure is NETWORK with the "cannot tell" message, and still signs out', async () => {
    const t = setup({ reauthRpc: new Error('Failed to fetch') });
    const result = await t.repo.requestDeletion(PASSWORD);
    expect(result.ok || result.error.code).toBe('NETWORK');
    expect(t.signOuts).toHaveLength(1);
    const thrown = setup({ signIn: new Error('Failed to fetch') });
    const r2 = await thrown.repo.requestDeletion(PASSWORD);
    expect(r2.ok || r2.error.code).toBe('NETWORK');
    expect(thrown.signOuts).toHaveLength(1);
  });

  it('a rate limit is RATE_LIMITED; no session is SIGNED_OUT', async () => {
    const t = setup({ signIn: { data: { session: null }, error: { code: 'over_request_rate_limit', status: 429 } } });
    const r = await t.repo.requestDeletion(PASSWORD);
    expect(r.ok || r.error.code).toBe('RATE_LIMITED');
    const none = setup({ session: null });
    const r2 = await none.repo.requestDeletion(PASSWORD);
    expect(r2.ok || r2.error.code).toBe('SIGNED_OUT');
    expect(none.signInCalls).toEqual([]);
  });
});

describe('SupabaseAccountRepository.changePassword (it-7 D4)', () => {
  it('a wrong current password never calls updateUser (checked by a fresh sign-in first, C52)', async () => {
    const t = setup({ signIn: { data: { session: null }, error: { code: 'invalid_credentials', status: 400 } } });
    const result = await t.repo.changePassword({ currentPassword: 'wrong', newPassword: 'new-password-1' });
    expect(result.ok || result.error.message).toBe('That is not your current password. Try again.');
    expect(t.updateCalls).toEqual([]);
    expect(t.signOuts).toHaveLength(1);
  });

  it('then sends the current password too, so GoTrue can check it as well', async () => {
    const t = setup({ updateUser: { error: { code: 'current_password_invalid', status: 400 } } });
    const result = await t.repo.changePassword({ currentPassword: PASSWORD, newPassword: 'new-password-1' });
    expect(result.ok || result.error.code).toBe('WRONG_PASSWORD');
    expect(t.signInCalls).toEqual([{ phone: USER.phone, password: PASSWORD }]);
    expect(t.updateCalls).toEqual([{ password: 'new-password-1', current_password: PASSWORD }]);
    expect(t.rpcCalls).toEqual([]);
  });

  it('same_password is SAME_PASSWORD; success is ok', async () => {
    const same = setup({ updateUser: { error: { code: 'same_password', status: 422 } } });
    const r = await same.repo.changePassword({ currentPassword: 'a', newPassword: 'a' });
    expect(r.ok || r.error.code).toBe('SAME_PASSWORD');
    const ok = setup();
    expect(await ok.repo.changePassword({ currentPassword: 'a', newPassword: 'b-longer-1' })).toEqual({ ok: true, data: null });
  });
});

describe('SupabaseAccountRepository details and deactivate', () => {
  it('saves details through update_my_profile and reads the row back', async () => {
    const t = setup({ mainRpc: { data: { display_name: 'Rosa', email: 'rosa@example.com' }, error: null, status: 200 } });
    const result = await t.repo.updateDetails({ displayName: 'Rosa', email: 'rosa@example.com' });
    expect(result).toEqual({ ok: true, data: { displayName: 'Rosa', email: 'rosa@example.com' } });
    expect(t.rpcCalls).toEqual([
      { client: 'main', fn: 'update_my_profile', args: { p_display_name: 'Rosa', p_email: 'rosa@example.com' } },
    ]);
  });

  it('a bad row or MDV01 is an error', async () => {
    const bad = setup({ mainRpc: { data: { email: null }, error: null, status: 200 } });
    const r = await bad.repo.updateDetails({ displayName: 'Rosa', email: null });
    expect(r.ok || r.error.code).toBe('UNKNOWN');
    const invalid = setup({ mainRpc: { data: null, error: { code: 'MDV01', message: 'x' }, status: 400 } });
    const r2 = await invalid.repo.updateDetails({ displayName: '', email: null });
    expect(r2.ok || r2.error.code).toBe('INVALID');
  });

  it('deactivates through deactivate_my_account', async () => {
    const t = setup();
    expect(await t.repo.deactivate()).toEqual({ ok: true, data: null });
    expect(t.rpcCalls.map((c) => c.fn)).toEqual(['deactivate_my_account']);
    const admin = setup({ mainRpc: { data: null, error: { code: 'MDA04', message: 'x' }, status: 400 } });
    const r = await admin.repo.deactivate();
    expect(r.ok || r.error.code).toBe('ADMIN_ACCOUNT');
  });
});

describe('the password never reaches an RPC (NFR-16)', () => {
  it('no recorded rpc argument contains the password', async () => {
    const t = setup({ reauthRpc: okRow });
    await t.repo.requestDeletion(PASSWORD);
    await t.repo.changePassword({ currentPassword: PASSWORD, newPassword: `${PASSWORD}-new` });
    await t.repo.updateDetails({ displayName: 'Rosa', email: null });
    await t.repo.deactivate();
    expect(JSON.stringify(t.rpcCalls)).not.toContain(PASSWORD);
  });
});
