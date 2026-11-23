import {
  AUTH_MESSAGES,
  validateCode,
  validateNewPassword,
  validatePhone,
  validateSignIn,
  validateSignUp,
} from './auth-validation';

describe('auth validation (plan D13)', () => {
  it('sign in: phone and password', () => {
    expect(validateSignIn({ phone: '', password: '' })).toEqual({
      phone: AUTH_MESSAGES.phoneEmpty,
      password: AUTH_MESSAGES.passwordEmpty,
    });
    expect(validateSignIn({ phone: '0817 555 0134', password: 'x' })).toEqual({
      phone: AUTH_MESSAGES.phoneInvalid,
    });
    expect(validateSignIn({ phone: '0917 555 0134', password: 'x' })).toEqual({});
  });

  it('sign up: every message', () => {
    expect(validateSignUp({ name: ' ', phone: ' ', password: 'short' })).toEqual({
      name: AUTH_MESSAGES.nameEmpty,
      phone: AUTH_MESSAGES.phoneEmpty,
      password: AUTH_MESSAGES.passwordShort,
    });
    expect(validateSignUp({ name: 'x'.repeat(81), phone: '0917 555 0134', password: 'p'.repeat(73) })).toEqual({
      name: AUTH_MESSAGES.nameLong,
      password: AUTH_MESSAGES.passwordLong,
    });
    expect(validateSignUp({ name: 'Rosa', phone: '+63 917 555 0134', password: 'p'.repeat(8) })).toEqual({});
  });

  it('the exact copy', () => {
    expect(AUTH_MESSAGES.nameEmpty).toBe('Enter your name. This is the name a companion sees in an alert.');
    expect(AUTH_MESSAGES.phoneInvalid).toBe('Enter a Philippine mobile number, like 0917 555 0134.');
    expect(AUTH_MESSAGES.passwordShort).toBe('Use at least 8 characters for your password.');
    expect(AUTH_MESSAGES.code).toBe('Enter the 6-digit code from the SMS.');
  });

  it('code: exactly six digits', () => {
    expect(validateCode('123456')).toEqual({});
    expect(validateCode('12345')).toEqual({ code: AUTH_MESSAGES.code });
    expect(validateCode('12345a')).toEqual({ code: AUTH_MESSAGES.code });
  });

  it('reset: the number alone, then the sign-up password rule (it-16 D8)', () => {
    expect(validatePhone('')).toEqual({ phone: AUTH_MESSAGES.phoneEmpty });
    expect(validatePhone('12345')).toEqual({ phone: AUTH_MESSAGES.phoneInvalid });
    expect(validatePhone('0917 000 0013')).toEqual({});
    expect(validateNewPassword('short')).toEqual({ password: AUTH_MESSAGES.passwordShort });
    expect(validateNewPassword('x'.repeat(73))).toEqual({ password: AUTH_MESSAGES.passwordLong });
    expect(validateNewPassword('a-new-password')).toEqual({});
  });
});
