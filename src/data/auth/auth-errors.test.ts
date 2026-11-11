import { AUTH_ERROR_MESSAGES, authErrorCode } from './auth-errors';
import { MOCK_ADMIN_PROFILE, MOCK_PROFILE, MockAuthRepository, MockAuthStore } from './mock-auth-repository';

describe('GoTrue error mapping (plan D12)', () => {
  it.each([
    ['invalid_credentials', 'INVALID_CREDENTIALS'],
    ['phone_not_confirmed', 'PHONE_NOT_CONFIRMED'],
    ['phone_exists', 'PHONE_TAKEN'],
    ['user_already_exists', 'PHONE_TAKEN'],
    ['weak_password', 'WEAK_PASSWORD'],
    ['otp_expired', 'CODE_INVALID'],
    ['over_sms_send_rate_limit', 'RATE_LIMITED'],
    ['over_request_rate_limit', 'RATE_LIMITED'],
    ['sms_send_failed', 'SMS_FAILED'],
    // it-7 D6: an administrator's ban shows the existing 146 message.
    ['user_banned', 'ADMIN_DEACTIVATED'],
  ])('%s -> %s', (code, expected) => {
    expect(authErrorCode({ code, status: 400, message: 'x' })).toBe(expected);
  });

  it('falls back on name, status and message', () => {
    expect(authErrorCode({ name: 'AuthRetryableFetchError', status: 0 })).toBe('NETWORK');
    expect(authErrorCode(new TypeError('Failed to fetch'))).toBe('NETWORK');
    expect(authErrorCode({ status: 429, message: 'slow down' })).toBe('RATE_LIMITED');
    expect(authErrorCode({ message: 'Invalid login credentials' })).toBe('INVALID_CREDENTIALS');
    expect(authErrorCode({ message: 'Token has expired or is invalid' })).toBe('CODE_INVALID');
    expect(authErrorCode({ code: 'something_new', message: 'boom' })).toBe('UNKNOWN');
    expect(authErrorCode(null)).toBe('UNKNOWN');
    expect(authErrorCode('oops')).toBe('UNKNOWN');
  });

  it('has the plan copy', () => {
    expect(AUTH_ERROR_MESSAGES.INVALID_CREDENTIALS).toEqual({
      title: 'Those details do not match an account.',
      body: 'Check the number and try the password again.',
    });
    expect(AUTH_ERROR_MESSAGES.ADMIN_DEACTIVATED.title).toBe('This account was deactivated by an administrator.');
    expect(AUTH_ERROR_MESSAGES.CODE_INVALID.title).toBe(
      'That code is not right or has expired. Check the SMS, or send a new code.',
    );
  });
});

describe('MockAuthRepository (plan D1)', () => {
  it('is always signed in as an active Rosa', async () => {
    const repo = new MockAuthRepository();
    expect(await repo.getSession()).toEqual({ userId: MOCK_PROFILE.id });
    expect(await repo.getProfile()).toEqual(MOCK_PROFILE);
    expect((await repo.signIn()).ok).toBe(true);
    expect(await repo.signUp({ phone: '+639170000010' })).toEqual({ ok: true, data: { phone: '+639170000010' } });
    expect((await repo.verifyPhone()).ok).toBe(true);
    expect((await repo.resendCode()).ok).toBe(true);
    expect((await repo.reactivate()).ok).toBe(true);
    expect((await repo.cancelDeletion()).ok).toBe(true);
    await repo.signOut();
    expect(await repo.getSession()).not.toBeNull();
    expect(typeof repo.onSessionChange(() => {})).toBe('function');
  });
});

describe('MockAuthStore (it-7)', () => {
  it('tells the session listener when the account changes, until unsubscribed', async () => {
    const store = new MockAuthStore();
    const repo = new MockAuthRepository(store);
    const seen: (string | undefined)[] = [];
    const stop = repo.onSessionChange((s) => seen.push(s?.userId));
    store.replace(MOCK_ADMIN_PROFILE);
    expect(await repo.getProfile()).toEqual(MOCK_ADMIN_PROFILE);
    expect(seen).toEqual([MOCK_ADMIN_PROFILE.id]);
    stop();
    store.update({ displayName: 'Jo' });
    expect(seen).toHaveLength(1);
    expect((await repo.getProfile()).displayName).toBe('Jo');
  });
});
