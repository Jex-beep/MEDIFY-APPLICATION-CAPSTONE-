import {
  ACCOUNT_MESSAGES,
  isValidEmail,
  normalizeEmail,
  validateDeletePassword,
  validateDetails,
  validateNewPhone,
  validatePhoneCode,
  validatePhonePassword,
  validatePasswordChange,
} from './account-validation';

describe('validateDetails (it-7 D5)', () => {
  it('accepts a name and no email', () => {
    expect(validateDetails({ name: 'Rosa', email: '' })).toEqual({});
    expect(validateDetails({ name: '  Rosa  ', email: '   ' })).toEqual({});
  });

  it('gives the name messages at the 80-character bound', () => {
    expect(validateDetails({ name: '   ', email: '' }).name).toBe(
      'Enter your name. This is the name a companion sees in an alert.',
    );
    expect(validateDetails({ name: 'a'.repeat(80), email: '' })).toEqual({});
    expect(validateDetails({ name: 'a'.repeat(81), email: '' }).name).toBe('Keep your name under 80 characters.');
  });

  it('normalises an upper-case email and rejects spaces and missing parts', () => {
    expect(normalizeEmail('  Rosa@Example.COM ')).toBe('rosa@example.com');
    expect(normalizeEmail('   ')).toBeNull();
    expect(validateDetails({ name: 'Rosa', email: 'ROSA@EXAMPLE.COM' })).toEqual({});
    for (const bad of ['x@y', 'a b@c.de', 'rosa.example.com', '@example.com', 'rosa@ex ample.com']) {
      expect(validateDetails({ name: 'Rosa', email: bad }).email).toBe(
        'Enter an email address like name@example.com, or leave it empty.',
      );
    }
    expect(isValidEmail(`${'a'.repeat(250)}@b.co`)).toBe(false);
    expect(isValidEmail(null)).toBe(true);
  });
});

describe('validatePasswordChange', () => {
  it('needs the current password', () => {
    expect(validatePasswordChange({ currentPassword: '', newPassword: 'longenough' }).currentPassword).toBe(
      'Enter your current password.',
    );
  });

  it('checks the 8 and 72 bounds and a repeat of the current one', () => {
    const at = (next: string) => validatePasswordChange({ currentPassword: 'old-password', newPassword: next });
    expect(at('1234567').newPassword).toBe('Use at least 8 characters for your password.');
    expect(at('12345678')).toEqual({});
    expect(at('a'.repeat(72))).toEqual({});
    expect(at('a'.repeat(73)).newPassword).toBe('Keep your password under 72 characters.');
    expect(at('old-password').newPassword).toBe('Choose a new password that is different from your current one.');
  });
});

describe('validateDeletePassword', () => {
  it('asks for the password when empty', () => {
    expect(validateDeletePassword('')).toEqual({ password: 'Enter your password to continue.' });
    expect(validateDeletePassword('x')).toEqual({});
    expect(ACCOUNT_MESSAGES.deletePasswordEmpty).toBe('Enter your password to continue.');
  });
});

describe('validateNewPhone (it-9 D9)', () => {
  it('accepts a Philippine mobile number in any spelling and returns it in E.164', () => {
    expect(validateNewPhone('0917 000 0020', '+639170000001')).toEqual({ phone: '+639170000020' });
    expect(validateNewPhone('+63 917-000-0020', null)).toEqual({ phone: '+639170000020' });
  });

  it('gives a message for an empty, a wrong and an unchanged number', () => {
    expect(validateNewPhone('  ', '+639170000001')).toEqual({ error: 'Enter your new mobile number.' });
    expect(validateNewPhone('12345', '+639170000001')).toEqual({
      error: 'Enter a Philippine mobile number, like 0917 555 0134.',
    });
    expect(validateNewPhone('0917 000 0001', '+639170000001')).toEqual({ error: 'That is already your number.' });
    expect(validateNewPhone('0917 000 0001', '639170000001')).toEqual({ error: 'That is already your number.' });
  });

  it('checks the password and the code fields', () => {
    expect(validatePhonePassword('')).toBe('Enter your password.');
    expect(validatePhonePassword('x')).toBeNull();
    expect(validatePhoneCode('12345')).toBe('Enter the 6-digit code from the SMS.');
    expect(validatePhoneCode('12345a')).toBe('Enter the 6-digit code from the SMS.');
    expect(validatePhoneCode('123456')).toBeNull();
  });
});
