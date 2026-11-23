import { RESET_MESSAGES, resetError, resetErrorCode } from './password-reset-errors';

describe('password reset errors (it-16 D2)', () => {
  test('maps the sign-in service codes', () => {
    expect(resetErrorCode({ code: 'otp_expired' })).toBe('CODE_INVALID');
    expect(resetErrorCode({ code: 'weak_password' })).toBe('WEAK_PASSWORD');
    expect(resetErrorCode({ code: 'same_password' })).toBe('SAME_PASSWORD');
    expect(resetErrorCode({ code: 'over_sms_send_rate_limit' })).toBe('RATE_LIMITED');
    expect(resetErrorCode({ code: 'over_request_rate_limit' })).toBe('RATE_LIMITED');
    expect(resetErrorCode({ code: 'user_banned' })).toBe('ADMIN_DEACTIVATED');
    expect(resetErrorCode({ code: 'session_not_found' })).toBe('NO_CODE_SESSION');
    expect(resetErrorCode({ code: 'reauthentication_needed' })).toBe('NO_CODE_SESSION');
  });

  test('a network failure is NETWORK, anything else UNKNOWN', () => {
    expect(resetErrorCode({ name: 'AuthRetryableFetchError' })).toBe('NETWORK');
    expect(resetErrorCode(new TypeError('Failed to fetch'))).toBe('NETWORK');
    expect(resetErrorCode({ code: 'something_new' })).toBe('UNKNOWN');
    expect(resetErrorCode(null)).toBe('UNKNOWN');
  });

  test('every code has a plain message, and a lost answer while saving never claims nothing changed', () => {
    for (const message of Object.values(RESET_MESSAGES)) expect(message.length).toBeGreaterThan(10);
    expect(resetError('NETWORK', 'request')).toEqual({
      ok: false,
      error: { code: 'NETWORK', message: RESET_MESSAGES.NETWORK },
    });
    const lost = resetError('NETWORK', 'password');
    expect(lost.ok === false && lost.error.message).toMatch(/cannot tell whether your password was changed/);
    expect(resetError('CODE_INVALID', 'verify')).toEqual({
      ok: false,
      error: { code: 'CODE_INVALID', message: RESET_MESSAGES.CODE_INVALID },
    });
  });

  test('no message says whether a number has an account', () => {
    for (const message of Object.values(RESET_MESSAGES)) {
      expect(message).not.toMatch(/no account|not registered|not found|does not exist/i);
    }
  });
});
