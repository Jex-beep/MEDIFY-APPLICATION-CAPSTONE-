import { normalizePhMobile } from '@/lib/phone';

import type { FieldErrors } from './medicine-validation';

/** Plan D13. Shown next to each field; the screens announce the first one. */
export const AUTH_MESSAGES = {
  nameEmpty: 'Enter your name. This is the name a companion sees in an alert.',
  nameLong: 'Keep your name under 80 characters.',
  phoneEmpty: 'Enter your mobile number.',
  phoneInvalid: 'Enter a Philippine mobile number, like 0917 555 0134.',
  passwordEmpty: 'Enter your password.',
  passwordShort: 'Use at least 8 characters for your password.',
  passwordLong: 'Keep your password under 72 characters.',
  code: 'Enter the 6-digit code from the SMS.',
} as const;

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;
const MAX_NAME = 80;

function compact(entries: readonly [string, string | null][]): FieldErrors {
  return Object.fromEntries(entries.filter((e): e is [string, string] => e[1] !== null));
}

function phoneError(phone: string): string | null {
  if (phone.trim().length === 0) return AUTH_MESSAGES.phoneEmpty;
  return normalizePhMobile(phone) ? null : AUTH_MESSAGES.phoneInvalid;
}

export function validateSignIn(input: { phone: string; password: string }): FieldErrors {
  return compact([
    ['phone', phoneError(input.phone)],
    ['password', input.password.length === 0 ? AUTH_MESSAGES.passwordEmpty : null],
  ]);
}

function newPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD) return AUTH_MESSAGES.passwordShort;
  if (password.length > MAX_PASSWORD) return AUTH_MESSAGES.passwordLong;
  return null;
}

function nameError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return AUTH_MESSAGES.nameEmpty;
  return trimmed.length > MAX_NAME ? AUTH_MESSAGES.nameLong : null;
}

export function validateSignUp(input: { name: string; phone: string; password: string }): FieldErrors {
  return compact([
    ['name', nameError(input.name)],
    ['phone', phoneError(input.phone)],
    ['password', newPasswordError(input.password)],
  ]);
}

/** "Forgot password?" step 1 (it-16 D8): the number only. */
export function validatePhone(phone: string): FieldErrors {
  return compact([['phone', phoneError(phone)]]);
}

/** "Forgot password?" step 3 (it-16 D8): the sign-up password rule. */
export function validateNewPassword(password: string): FieldErrors {
  return compact([['password', newPasswordError(password)]]);
}

export function validateCode(code: string): FieldErrors {
  return /^\d{6}$/.test(code) ? {} : { code: AUTH_MESSAGES.code };
}
