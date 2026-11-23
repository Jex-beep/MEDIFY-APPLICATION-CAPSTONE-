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
    expect(ACCOUNT_ERROR_MESSAGES.smsRequired).toBe(
      'For your safety, sign out, then use "Forgot password?" on the Log in screen to set a new password.',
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

describe('changing the number (it-9 D9)', () => {
  it.each([
    ['WRONG_PASSWORD', 'That is not your password. Try again.'],
    ['PHONE_TAKEN', 'That number already has a Medify account.'],
    ['SAME_PHONE', 'That is already your number.'],
    ['CODE_INVALID', 'That code is not right, or it has expired. Check it, or send a new code.'],
    ['SMS_FAILED', 'Medify could not send a code to that number. Check the number and try again.'],
    ['INVALID', 'Enter a Philippine mobile number, like 0917 555 0134.'],
    [
      'NETWORK',
      'We could not reach Medify, so we cannot tell whether your number was changed. Check your connection, then open Your account again to see which number it shows.',
    ],
  ] as const)('%s', (code, message) => {
    expect(accountMessage(code, 'phone')).toBe(message);
  });

  it('maps the auth service answers observed on the local stack', () => {
    expect(accountErrorFromAuth({ code: 'phone_exists', status: 422 }, 'phone').code).toBe('PHONE_TAKEN');
    expect(accountErrorFromAuth({ code: 'sms_send_failed', status: 422 }, 'phone').code).toBe('SMS_FAILED');
    expect(accountErrorFromAuth({ code: 'otp_expired', status: 403 }, 'phone').code).toBe('CODE_INVALID');
    expect(accountErrorFromAuth({ code: 'over_sms_send_rate_limit', status: 429 }, 'phone').code).toBe('RATE_LIMITED');
    expect(accountErrorFromAuth({ code: 'invalid_credentials', status: 400 }, 'phone').code).toBe('WRONG_PASSWORD');
    expect(accountErrorFromAuth({ name: 'AuthRetryableFetchError', status: 0 }, 'phone').code).toBe('NETWORK');
  });

  it('the other actions keep their wording', () => {
    expect(accountMessage('INVALID', 'details')).toBe('Check your name and email address, then save again.');
    expect(accountMessage('WRONG_PASSWORD', 'password')).toBe('That is not your current password. Try again.');
  });
});
