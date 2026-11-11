import {
  ACCOUNT_ERROR_MESSAGES,
  ACCOUNT_NETWORK_MESSAGES,
  accountErrorFromAuth,
  accountErrorFromDb,
  accountMessage,
} from './account-errors';

const db = (code: string) => ({ kind: 'db' as const, code, message: 'raw server text' });

describe('account errors (it-7 D8)', () => {
  it.each([
    ['MDV01', 'INVALID', 'Check your name and email address, then save again.'],
    ['MDA03', 'STATE_CHANGED', "Your account's status changed. Refresh and try again."],
    ['MDA04', 'ADMIN_ACCOUNT', "Administrator accounts can't be deactivated or deleted here."],
    ['MDA05', 'REAUTH_REQUIRED', 'Please enter your password again to confirm.'],
    ['MDA01', 'ADMIN_DEACTIVATED', 'This account was deactivated by an administrator.'],
    ['XX000', 'UNKNOWN', 'Something went wrong on our side. Try again in a moment.'],
  ])('%s -> %s', (code, expected, message) => {
    expect(accountErrorFromDb(db(code), 'details')).toEqual({ code: expected, message });
  });

  it('never shows a SQLSTATE or the raw text', () => {
    for (const code of ['MDV01', 'MDA03', 'MDA04', 'MDA05', 'MDA06', 'MDX01', '42501']) {
      const { message } = accountErrorFromDb(db(code), 'delete');
      expect(message).not.toContain(code);
      expect(message).not.toContain('raw server text');
    }
  });

  it('says what may have happened when the network fails, per action', () => {
    expect(accountErrorFromDb({ kind: 'network' }, 'delete').message).toBe(ACCOUNT_NETWORK_MESSAGES.delete);
    expect(accountErrorFromDb({ kind: 'network' }, 'details').message).toBe(ACCOUNT_NETWORK_MESSAGES.details);
    expect(accountErrorFromDb({ kind: 'network' }, 'deactivate').code).toBe('NETWORK');
    expect(ACCOUNT_NETWORK_MESSAGES.delete).toBe(
      "We could not reach Medify, so we cannot tell whether your request was received. Check your connection, then sign in again to see your account's status.",
    );
    expect(accountErrorFromDb({ kind: 'auth' }, 'details').code).toBe('SIGNED_OUT');
  });

  it('maps GoTrue answers', () => {
    expect(accountErrorFromAuth({ code: 'current_password_invalid' }, 'password')).toEqual({
      code: 'WRONG_PASSWORD',
      message: 'That is not your current password. Try again.',
    });
    expect(accountErrorFromAuth({ code: 'invalid_credentials' }, 'delete').message).toBe(
      'That password is not right. Try again.',
    );
    expect(accountErrorFromAuth({ code: 'same_password' }, 'password').code).toBe('SAME_PASSWORD');
    expect(accountErrorFromAuth({ code: 'weak_password' }, 'password').code).toBe('WEAK_PASSWORD');
    expect(accountErrorFromAuth({ code: 'reauthentication_needed' }, 'password').message).toBe(
      ACCOUNT_ERROR_MESSAGES.smsRequired,
    );
    expect(accountErrorFromAuth({ code: 'over_request_rate_limit' }, 'delete').code).toBe('RATE_LIMITED');
    expect(accountErrorFromAuth({ code: 'user_banned' }, 'delete').code).toBe('ADMIN_DEACTIVATED');
    expect(accountErrorFromAuth({ name: 'AuthRetryableFetchError', status: 0 }, 'delete').code).toBe('NETWORK');
    expect(accountErrorFromAuth('boom', 'delete').code).toBe('UNKNOWN');
  });

  it('has a message for every code', () => {
    expect(accountMessage('SIGNED_OUT', 'details')).toBe('You have been signed out. Please sign in again.');
    expect(accountMessage('RATE_LIMITED', 'delete')).toBe('Too many tries. Wait a minute, then try again.');
  });
});
