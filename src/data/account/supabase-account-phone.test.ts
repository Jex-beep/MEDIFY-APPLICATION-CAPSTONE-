import type { SupabaseClient } from '@supabase/supabase-js';

import { SupabaseAccountRepository } from './supabase-account-repository';

const PASSWORD = 'secret-pass-123';
const USER = { id: 'user-1', phone: '639170000021' };
const NEW = '+639170000022';

type Answer = { data?: unknown; error: unknown };

interface FakeOptions {
  getUser?: Answer | Error;
  signIn?: Answer;
  updateUser?: Answer | Error;
  verifyOtp?: Answer | Error;
  resend?: Answer | Error;
  refresh?: Error;
}

const answer = (value: Answer | Error | undefined, fallback: Answer): Answer => {
  if (value instanceof Error) throw value;
  return value ?? fallback;
};

function setup(options: FakeOptions = {}) {
  const calls: { fn: string; args: unknown }[] = [];
  const log = (fn: string, args?: unknown) => calls.push({ fn, args });
  const main = {
    auth: {
      getSession: async () => ({ data: { session: { user: USER } } }),
      getUser: async () => {
        log('getUser');
        return answer(options.getUser, { data: { user: USER }, error: null });
      },
      updateUser: async (attrs: unknown) => {
        log('updateUser', attrs);
        return answer(options.updateUser, { data: { user: { ...USER, new_phone: '639170000022' } }, error: null });
      },
      verifyOtp: async (input: unknown) => {
        log('verifyOtp', input);
        return answer(options.verifyOtp, {
          data: { user: { id: USER.id, phone: '639170000022' }, session: { user: { id: USER.id, phone: '639170000022' } } },
          error: null,
        });
      },
      resend: async (input: unknown) => {
        log('resend', input);
        return answer(options.resend, { data: {}, error: null });
      },
      refreshSession: async () => {
        log('refreshSession');
        if (options.refresh) throw options.refresh;
        return { data: {}, error: null };
      },
    },
    rpc: async (fn: string, args?: unknown) => {
      log(`rpc:${fn}`, args);
      return { data: null, error: null, status: 200 };
    },
  };
  const reauth = {
    auth: {
      signInWithPassword: async (input: unknown) => {
        log('reauth.signIn', input);
        return options.signIn ?? { data: { session: { user: { id: USER.id } } }, error: null };
      },
      signOut: async () => {
        log('reauth.signOut');
        return { error: null };
      },
    },
  };
  const repo = new SupabaseAccountRepository(main as unknown as SupabaseClient, () => reauth as unknown as SupabaseClient);
  return { repo, calls, fns: () => calls.map((c) => c.fn) };
}

describe('SupabaseAccountRepository.requestPhoneChange (it-9 D9)', () => {
  it('checks the password by a fresh sign-in, then asks for the code on the main client', async () => {
    const t = setup();
    expect(await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: '0917 000 0022' })).toEqual({
      ok: true,
      data: { phone: NEW },
    });
    expect(t.fns()).toEqual(['getUser', 'reauth.signIn', 'updateUser', 'reauth.signOut']);
    expect(t.calls[1].args).toEqual({ phone: USER.phone, password: PASSWORD });
    expect(t.calls[2].args).toEqual({ phone: NEW });
  });

  it('an invalid number never leaves the device', async () => {
    const t = setup();
    const r = await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: '12345' });
    expect(r.ok || r.error).toEqual({ code: 'INVALID', message: 'Enter a Philippine mobile number, like 0917 555 0134.' });
    expect(t.calls).toEqual([]);
  });

  it('the same number is refused here: the auth service would accept it silently', async () => {
    const t = setup();
    const r = await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: '0917 000 0021' });
    expect(r.ok || r.error.code).toBe('SAME_PHONE');
    expect(t.fns()).toEqual(['getUser']);
  });

  it('reads the number from the server, not from a session that may be out of date', async () => {
    const t = setup({ getUser: { data: { user: { id: USER.id, phone: '639170000022' } }, error: null } });
    const r = await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r.ok || r.error.code).toBe('SAME_PHONE');
  });

  it('a wrong password stops before updateUser: no code is sent', async () => {
    const t = setup({ signIn: { data: { session: null }, error: { code: 'invalid_credentials', status: 400 } } });
    const r = await t.repo.requestPhoneChange({ password: 'wrong', newPhone: NEW });
    expect(r.ok || r.error).toEqual({ code: 'WRONG_PASSWORD', message: 'That is not your password. Try again.' });
    expect(t.fns()).toEqual(['getUser', 'reauth.signIn', 'reauth.signOut']);
  });

  it('a sign-in that lands on another account reads as a wrong password', async () => {
    const t = setup({ signIn: { data: { session: { user: { id: 'someone-else' } } }, error: null } });
    const r = await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r.ok || r.error.code).toBe('WRONG_PASSWORD');
    expect(t.fns()).not.toContain('updateUser');
  });

  it.each([
    ['phone_exists', 422, 'PHONE_TAKEN'],
    ['over_sms_send_rate_limit', 429, 'RATE_LIMITED'],
    ['sms_send_failed', 422, 'SMS_FAILED'],
  ])('%s is %s', async (code, status, expected) => {
    const t = setup({ updateUser: { data: { user: null }, error: { code, status } } });
    const r = await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r.ok || r.error.code).toBe(expected);
    expect(t.fns()).toContain('reauth.signOut');
  });

  it('no user is SIGNED_OUT; a failed read or a thrown request is NETWORK with the "cannot tell" message', async () => {
    const none = setup({ getUser: { data: { user: null }, error: null } });
    const r = await none.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r.ok || r.error.code).toBe('SIGNED_OUT');
    const offline = setup({ getUser: new Error('Failed to fetch') });
    const r2 = await offline.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r2.ok || r2.error.code).toBe('NETWORK');
    const thrown = setup({ updateUser: new Error('Failed to fetch') });
    const r3 = await thrown.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    expect(r3.ok || r3.error.message).toMatch(/cannot tell whether your number was changed/);
  });
});

describe('SupabaseAccountRepository.confirmPhoneChange (it-9 D9)', () => {
  it('verifies the code as a phone change; the new session already carries the number', async () => {
    const t = setup();
    expect(await t.repo.confirmPhoneChange({ newPhone: '0917 000 0022', code: '123456' })).toEqual({
      ok: true,
      data: { phone: NEW },
    });
    expect(t.calls).toEqual([{ fn: 'verifyOtp', args: { phone: NEW, token: '123456', type: 'phone_change' } }]);
  });

  it('refreshes the session (best effort) when the answer does not carry the new number', async () => {
    const t = setup({ verifyOtp: { data: { user: { id: USER.id }, session: null }, error: null }, refresh: new Error('offline') });
    expect((await t.repo.confirmPhoneChange({ newPhone: NEW, code: '123456' })).ok).toBe(true);
    expect(t.fns()).toEqual(['verifyOtp', 'refreshSession']);
  });

  it('a wrong or expired code is CODE_INVALID', async () => {
    const t = setup({ verifyOtp: { data: { user: null, session: null }, error: { code: 'otp_expired', status: 403 } } });
    const r = await t.repo.confirmPhoneChange({ newPhone: NEW, code: '000000' });
    expect(r.ok || r.error).toEqual({
      code: 'CODE_INVALID',
      message: 'That code is not right, or it has expired. Check it, or send a new code.',
    });
  });

  it('a code that is not six digits, or a bad number, never reaches the auth service', async () => {
    const t = setup();
    const short = await t.repo.confirmPhoneChange({ newPhone: NEW, code: '12345' });
    expect(short.ok || short.error.code).toBe('CODE_INVALID');
    const bad = await t.repo.confirmPhoneChange({ newPhone: 'x', code: '123456' });
    expect(bad.ok || bad.error.code).toBe('INVALID');
    expect(t.calls).toEqual([]);
  });

  it('an answer for another account is never reported as a changed number', async () => {
    const t = setup({ verifyOtp: { data: { user: { id: 'someone-else', phone: '639170000022' }, session: null }, error: null } });
    const r = await t.repo.confirmPhoneChange({ newPhone: NEW, code: '123456' });
    expect(r.ok || r.error.code).toBe('UNKNOWN');
  });

  it('a thrown request is NETWORK', async () => {
    const t = setup({ verifyOtp: new Error('Failed to fetch') });
    const r = await t.repo.confirmPhoneChange({ newPhone: NEW, code: '123456' });
    expect(r.ok || r.error.code).toBe('NETWORK');
  });
});

describe('SupabaseAccountRepository.resendPhoneChange (it-9 D9)', () => {
  it('asks for a new phone-change code', async () => {
    const t = setup();
    expect(await t.repo.resendPhoneChange('0917 000 0022')).toEqual({ ok: true, data: null });
    expect(t.calls).toEqual([{ fn: 'resend', args: { type: 'phone_change', phone: NEW } }]);
  });

  it('maps a rate limit, a thrown request and a bad number', async () => {
    const limited = setup({ resend: { error: { code: 'over_sms_send_rate_limit', status: 429 } } });
    const r = await limited.repo.resendPhoneChange(NEW);
    expect(r.ok || r.error.code).toBe('RATE_LIMITED');
    const thrown = setup({ resend: new Error('Failed to fetch') });
    const r2 = await thrown.repo.resendPhoneChange(NEW);
    expect(r2.ok || r2.error.code).toBe('NETWORK');
    const bad = await setup().repo.resendPhoneChange('x');
    expect(bad.ok || bad.error.code).toBe('INVALID');
  });
});

describe('the password never reaches an RPC or the phone calls (NFR-16)', () => {
  it('only the re-auth sign-in carries it', async () => {
    const t = setup();
    await t.repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW });
    await t.repo.confirmPhoneChange({ newPhone: NEW, code: '123456' });
    const others = t.calls.filter((c) => c.fn !== 'reauth.signIn');
    expect(JSON.stringify(others)).not.toContain(PASSWORD);
  });
});
