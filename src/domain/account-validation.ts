import { AUTH_MESSAGES, MAX_PASSWORD, MIN_PASSWORD } from './auth-validation';
import type { FieldErrors } from './medicine-validation';

/** My Account field messages (it-7 D5). Shown next to each field; the screen announces the first. */
export const ACCOUNT_MESSAGES = {
  nameEmpty: AUTH_MESSAGES.nameEmpty,
  nameLong: AUTH_MESSAGES.nameLong,
  emailInvalid: 'Enter an email address like name@example.com, or leave it empty.',
  currentPasswordEmpty: 'Enter your current password.',
  passwordShort: AUTH_MESSAGES.passwordShort,
  passwordLong: AUTH_MESSAGES.passwordLong,
  passwordSame: 'Choose a new password that is different from your current one.',
  deletePasswordEmpty: 'Enter your password to continue.',
} as const;

export const MAX_NAME = 80;
export const MAX_EMAIL = 254;
/** The same rule as the profiles_email_ck check in the database. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function compact(entries: readonly [string, string | null][]): FieldErrors {
  return Object.fromEntries(entries.filter((e): e is [string, string] => e[1] !== null));
}

/** Trimmed and lower-cased; an empty field is no email (null). */
export function normalizeEmail(email: string): string | null {
  const value = email.trim().toLowerCase();
  return value === '' ? null : value;
}

export function isValidEmail(email: string | null): boolean {
  return email === null || (email.length <= MAX_EMAIL && EMAIL.test(email));
}

function nameError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return ACCOUNT_MESSAGES.nameEmpty;
  return trimmed.length > MAX_NAME ? ACCOUNT_MESSAGES.nameLong : null;
}

export function validateDetails(input: { name: string; email: string }): FieldErrors {
  return compact([
    ['name', nameError(input.name)],
    ['email', isValidEmail(normalizeEmail(input.email)) ? null : ACCOUNT_MESSAGES.emailInvalid],
  ]);
}

function newPasswordError(current: string, next: string): string | null {
  if (next.length < MIN_PASSWORD) return ACCOUNT_MESSAGES.passwordShort;
  if (next.length > MAX_PASSWORD) return ACCOUNT_MESSAGES.passwordLong;
  return current.length > 0 && next === current ? ACCOUNT_MESSAGES.passwordSame : null;
}

export function validatePasswordChange(input: { currentPassword: string; newPassword: string }): FieldErrors {
  return compact([
    ['currentPassword', input.currentPassword.length === 0 ? ACCOUNT_MESSAGES.currentPasswordEmpty : null],
    ['newPassword', newPasswordError(input.currentPassword, input.newPassword)],
  ]);
}

export function validateDeletePassword(password: string): FieldErrors {
  return password.length === 0 ? { password: ACCOUNT_MESSAGES.deletePasswordEmpty } : {};
}
