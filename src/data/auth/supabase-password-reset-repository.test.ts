import type { SupabaseClient } from '@supabase/supabase-js';

import { SupabasePasswordResetRepository } from './supabase-password-reset-repository';

const PHONE = '+639170000013';
const SESSION = { user: { id: 'u1', phone: '639170000013' }, access_token: 't' };

interface FakeOptions {
  otpError?: unknown;
  otpThrows?: unknown;
  verify?: { data: unknown; error: unknown };
  state?: string | null;
  stateError?: unknown;
  updateError?: unknown;
  updateThrows?: unknown;
  globalSignOutError?: unknown;
}

type Call = [string, unknown];

function fakeClient(options: FakeOptions = {}) {
  const calls: Call[] = [];
  const rpc = jest.fn();
  const client = {
    rpc,
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          maybeSingle: async () => {
            calls.push(['from', { table, id }]);
            if (options.stateError) return { data: null, error: options.stateError };
            return { data: options.state === null ? null : { state: options.state ?? 'active' }, error: null };
          },
        }),
      }),
    }),
    auth: {
      signInWithOtp: async (args: unknown) => {
        calls.push(['signInWithOtp', args]);
        if (options.otpThrows) throw options.otpThrows;
        return { data: {}, error: options.otpError ?? null };
      },
      verifyOtp: async (args: unknown) => {
        calls.push(['verifyOtp', args]);
        return options.verify ?? { data: { session: SESSION, user: SESSION.user }, error: null };
      },
      updateUser: async (args: unknown) => {
        calls.push(['updateUser', args]);
        if (options.updateThrows) throw options.updateThrows;
        return { data: {}, error: options.updateError ?? null };
      },
      signOut: async (args: unknown) => {
        calls.push(['signOut', args]);
        const scope = (args as { scope?: string }).scope;
        return { error: scope === 'global' ? (options.globalSignOutError ?? null) : null };
      },
    },
  };
  return { client: client as unknown as SupabaseClient, calls, rpc };
}

function repoWith(options: FakeOptions = {}) {
  const fake = fakeClient(options);
  return { repo: new SupabasePasswordResetRepository(() => fake.client), ...fake };
}

const names = (calls: Call[]) => calls.map(([name]) => name);

describe('requestCode (it-16 D1, D2)', () => {
  test('asks for a code for an existing account only, with the number in E.164', async () => {
    const { repo, calls } = repoWith();
    await expect(repo.requestCode('0917 000 0013')).resolves.toEqual({ ok: true, data: null });
    expect(calls).toContainEqual(['signInWithOtp', { phone: PHONE, options: { shouldCreateUser: false } }]);
  });

  test.each(['otp_disabled', 'user_not_found', 'sms_send_failed', 'user_banned'])(
    'answers ok for %s, so a number is never revealed as registered or not',
    async (code) => {
      const { repo } = repoWith({ otpError: { code, status: 422 } });
      await expect(repo.requestCode('09170000013')).resolves.toEqual({ ok: true, data: null });
    },
  );

  test.each([
    [{ status: 500, message: 'Unexpected status code returned from hook: 500' }],
    [{ status: 500, code: 'unexpected_failure', message: 'The code could not be sent.' }],
    [{ status: 500, message: 'Service currently unavailable due to hook' }],
    [{ status: 422, code: 'hook_timeout', message: 'Failed to reach hook within maximum time' }],
    [{ status: 422, code: 'hook_timeout_after_retry', message: 'Failed to reach hook after maximum retries' }],
  ])('answers ok when the send-SMS hook fails (%o), like sms_send_failed (it-17 D7)', async (otpError) => {
    // Unknown numbers never reach the hook, so a failed send must look like any other answer.
    const { repo } = repoWith({ otpError });
    await expect(repo.requestCode(PHONE)).resolves.toEqual({ ok: true, data: null });
  });

  test('still reports a refused request and an unreachable service', async () => {
    const refused = await repoWith({ otpError: { status: 400, code: 'validation_failed' } }).repo.requestCode(PHONE);
    expect(refused).toMatchObject({ ok: false, error: { code: 'UNKNOWN' } });
    const down = { name: 'AuthRetryableFetchError', status: 503, message: 'Service Unavailable' };
    expect(await repoWith({ otpError: down }).repo.requestCode(PHONE)).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
  });

  test('reports a rate limit and a lost connection', async () => {
    const limited = await repoWith({ otpError: { code: 'over_sms_send_rate_limit' } }).repo.requestCode(PHONE);
    expect(limited).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    const lost = await repoWith({ otpThrows: new TypeError('Failed to fetch') }).repo.requestCode(PHONE);
    expect(lost).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
  });

  test('an invalid number calls nothing', async () => {
    const { repo, calls } = repoWith();
    await expect(repo.requestCode('12345')).resolves.toMatchObject({ ok: false, error: { code: 'UNKNOWN' } });
    expect(names(calls)).not.toContain('signInWithOtp');
  });
});

describe('verifyCode', () => {
  test('checks the code as an SMS code for that number', async () => {
    const { repo, calls } = repoWith();
    await expect(repo.verifyCode('09170000013', '123456')).resolves.toEqual({ ok: true, data: null });
    expect(calls).toContainEqual(['verifyOtp', { phone: PHONE, token: '123456', type: 'sms' }]);
  });

  test('a wrong or expired code, and a code that is not six digits', async () => {
    const wrong = repoWith({ verify: { data: { session: null }, error: { code: 'otp_expired' } } });
    await expect(wrong.repo.verifyCode(PHONE, '000000')).resolves.toMatchObject({ error: { code: 'CODE_INVALID' } });
    const noSession = repoWith({ verify: { data: { session: null }, error: null } });
    await expect(noSession.repo.verifyCode(PHONE, '123456')).resolves.toMatchObject({ error: { code: 'CODE_INVALID' } });
    const short = repoWith();
    await expect(short.repo.verifyCode(PHONE, '12345')).resolves.toMatchObject({ error: { code: 'CODE_INVALID' } });
    expect(names(short.calls)).not.toContain('verifyOtp');
  });

  test('an account an administrator deactivated cannot be reset', async () => {
    const banned = repoWith({ verify: { data: { session: null }, error: { code: 'user_banned' } } });
    await expect(banned.repo.verifyCode(PHONE, '123456')).resolves.toMatchObject({ error: { code: 'ADMIN_DEACTIVATED' } });
    const state = repoWith({ state: 'admin_deactivated' });
    await expect(state.repo.verifyCode(PHONE, '123456')).resolves.toMatchObject({ error: { code: 'ADMIN_DEACTIVATED' } });
    expect(state.calls).toContainEqual(['from', { table: 'account_status', id: 'u1' }]);
    expect(state.calls).toContainEqual(['signOut', { scope: 'local' }]);
    await expect(state.repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });

  test('fails closed when the account state cannot be read', async () => {
    for (const options of [{ stateError: { code: 'PGRST301' } }, { state: null }]) {
      const { repo, calls } = repoWith(options);
      await expect(repo.verifyCode(PHONE, '123456')).resolves.toMatchObject({ ok: false, error: { code: 'UNKNOWN' } });
      expect(calls).toContainEqual(['signOut', { scope: 'local' }]);
      await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
    }
  });
});

describe('setPassword', () => {
  test('without a verified code it calls nothing', async () => {
    const { repo, calls } = repoWith();
    await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
    expect(names(calls)).not.toContain('updateUser');
  });

  test('sets the password with the sign-in service, then ends every session everywhere', async () => {
    const { repo, calls, rpc } = repoWith();
    await repo.verifyCode(PHONE, '123456');
    await expect(repo.setPassword('new-password-1')).resolves.toEqual({ ok: true, data: { phone: PHONE } });
    const after = calls.slice(names(calls).indexOf('updateUser'));
    expect(after).toEqual([
      ['updateUser', { password: 'new-password-1' }],
      ['signOut', { scope: 'global' }],
    ]);
    // The password never goes to a Medify database function.
    expect(rpc).not.toHaveBeenCalled();
    expect(JSON.stringify(calls.filter(([name]) => name === 'from'))).not.toContain('new-password-1');
    await expect(repo.setPassword('new-password-2')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });

  test('a weak or unchanged password keeps the code, so the person can try another', async () => {
    const weak = repoWith({ updateError: { code: 'weak_password' } });
    await weak.repo.verifyCode(PHONE, '123456');
    await expect(weak.repo.setPassword('short')).resolves.toMatchObject({ error: { code: 'WEAK_PASSWORD' } });
    await expect(weak.repo.setPassword('short-again')).resolves.toMatchObject({ error: { code: 'WEAK_PASSWORD' } });
    const same = repoWith({ updateError: { code: 'same_password' } });
    await same.repo.verifyCode(PHONE, '123456');
    await expect(same.repo.setPassword('old-password')).resolves.toMatchObject({ error: { code: 'SAME_PASSWORD' } });
  });

  test('an expired code session means starting again', async () => {
    const { repo } = repoWith({ updateError: { code: 'session_not_found' } });
    await repo.verifyCode(PHONE, '123456');
    await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });

  test('a lost answer says it cannot tell whether the password changed', async () => {
    const { repo } = repoWith({ updateThrows: new TypeError('Failed to fetch') });
    await repo.verifyCode(PHONE, '123456');
    const result = await repo.setPassword('new-password-1');
    expect(result).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
    expect(result.ok === false && result.error.message).toMatch(/cannot tell whether your password was changed/);
  });

  test('if ending the other sessions fails, the password still changed: ok, and the code session is dropped', async () => {
    const { repo, calls } = repoWith({ globalSignOutError: { code: 'unexpected_failure' } });
    await repo.verifyCode(PHONE, '123456');
    await expect(repo.setPassword('new-password-1')).resolves.toEqual({ ok: true, data: { phone: PHONE } });
    expect(calls.slice(-2)).toEqual([
      ['signOut', { scope: 'global' }],
      ['signOut', { scope: 'local' }],
    ]);
  });
});

describe('cancel', () => {
  test('drops the code session', async () => {
    const { repo, calls } = repoWith();
    await repo.verifyCode(PHONE, '123456');
    await repo.cancel();
    expect(calls.at(-1)).toEqual(['signOut', { scope: 'local' }]);
    await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });

  test('asking for a new code also drops an earlier code session', async () => {
    const { repo } = repoWith();
    await repo.verifyCode(PHONE, '123456');
    await repo.requestCode(PHONE);
    await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });

  test('a code checked for one number cannot set the password after a different number is asked for', async () => {
    const { repo } = repoWith();
    await repo.verifyCode(PHONE, '123456');
    await repo.requestCode('09170000014');
    await expect(repo.setPassword('new-password-1')).resolves.toMatchObject({ error: { code: 'NO_CODE_SESSION' } });
  });
});
