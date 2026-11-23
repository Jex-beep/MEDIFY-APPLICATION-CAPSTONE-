import { AUTH_ERROR_MESSAGES, authErrorCode } from '../auth/auth-errors';
import type { DbError } from '../supabase/gateway';
import { RPC_MESSAGES, type PlainError } from '../supabase/rpc-errors';

import type { AccountAction, AccountErrorCode } from './account-repository';

/** Plain-language My Account errors (it-7 D8). No SQLSTATE or GoTrue code is ever shown. */
export const ACCOUNT_ERROR_MESSAGES = {
  invalid: 'Check your name and email address, then save again.',
  wrongPasswordDelete: 'That password is not right. Try again.',
  wrongPasswordChange: 'That is not your current password. Try again.',
  wrongPasswordPhone: 'That is not your password. Try again.',
  invalidPhone: 'Enter a Philippine mobile number, like 0917 555 0134.',
  phoneTaken: 'That number already has a Medify account.',
  samePhone: 'That is already your number.',
  codeInvalid: 'That code is not right, or it has expired. Check it, or send a new code.',
  smsFailed: 'Medify could not send a code to that number. Check the number and try again.',
  samePassword: 'Choose a new password that is different from your current one.',
  weakPassword: AUTH_ERROR_MESSAGES.WEAK_PASSWORD.title,
  smsRequired: 'For your safety, sign out, then use "Forgot password?" on the Log in screen to set a new password.',
  reauthRequired: 'Please enter your password again to confirm.',
  rateLimited: AUTH_ERROR_MESSAGES.RATE_LIMITED.title,
  stateChanged: "Your account's status changed. Refresh and try again.",
  adminAccount: "Administrator accounts can't be deactivated or deleted here.",
  adminDeactivated: AUTH_ERROR_MESSAGES.ADMIN_DEACTIVATED.title,
  signedOut: RPC_MESSAGES.signedOut,
  unknown: RPC_MESSAGES.unknown,
} as const;

/** The response may be lost after the write, so a network failure never claims nothing happened. */
export const ACCOUNT_NETWORK_MESSAGES: Readonly<Record<AccountAction, string>> = {
  details:
    'We could not reach Medify, so we cannot tell whether your details were saved. Check your connection, then try again.',
  password:
    'We could not reach Medify, so we cannot tell whether your password was changed. Check your connection, then try signing in with your new password.',
  deactivate:
    'We could not reach Medify, so we cannot tell whether your account was deactivated. Check your connection, then open Your account again.',
  delete:
    "We could not reach Medify, so we cannot tell whether your request was received. Check your connection, then sign in again to see your account's status.",
  phone:
    'We could not reach Medify, so we cannot tell whether your number was changed. Check your connection, then open Your account again to see which number it shows.',
};

const WRONG_PASSWORD_MESSAGES: Readonly<Record<AccountAction, string>> = {
  details: ACCOUNT_ERROR_MESSAGES.wrongPasswordChange,
  password: ACCOUNT_ERROR_MESSAGES.wrongPasswordChange,
  deactivate: ACCOUNT_ERROR_MESSAGES.wrongPasswordChange,
  delete: ACCOUNT_ERROR_MESSAGES.wrongPasswordDelete,
  phone: ACCOUNT_ERROR_MESSAGES.wrongPasswordPhone,
};

export type AccountError = PlainError<AccountErrorCode>;

export function accountError(code: AccountErrorCode, action: AccountAction): AccountError {
  return { code, message: accountMessage(code, action) };
}

export function accountMessage(code: AccountErrorCode, action: AccountAction): string {
  switch (code) {
    case 'INVALID':
      return action === 'phone' ? ACCOUNT_ERROR_MESSAGES.invalidPhone : ACCOUNT_ERROR_MESSAGES.invalid;
    case 'WRONG_PASSWORD':
      return WRONG_PASSWORD_MESSAGES[action];
    case 'PHONE_TAKEN':
      return ACCOUNT_ERROR_MESSAGES.phoneTaken;
    case 'SAME_PHONE':
      return ACCOUNT_ERROR_MESSAGES.samePhone;
    case 'CODE_INVALID':
      return ACCOUNT_ERROR_MESSAGES.codeInvalid;
    case 'SMS_FAILED':
      return ACCOUNT_ERROR_MESSAGES.smsFailed;
    case 'SAME_PASSWORD':
      return ACCOUNT_ERROR_MESSAGES.samePassword;
    case 'WEAK_PASSWORD':
      return ACCOUNT_ERROR_MESSAGES.weakPassword;
    case 'SMS_REQUIRED':
      return ACCOUNT_ERROR_MESSAGES.smsRequired;
    case 'REAUTH_REQUIRED':
      return ACCOUNT_ERROR_MESSAGES.reauthRequired;
    case 'RATE_LIMITED':
      return ACCOUNT_ERROR_MESSAGES.rateLimited;
    case 'STATE_CHANGED':
      return ACCOUNT_ERROR_MESSAGES.stateChanged;
    case 'ADMIN_ACCOUNT':
      return ACCOUNT_ERROR_MESSAGES.adminAccount;
    case 'ADMIN_DEACTIVATED':
      return ACCOUNT_ERROR_MESSAGES.adminDeactivated;
    case 'SIGNED_OUT':
      return ACCOUNT_ERROR_MESSAGES.signedOut;
    case 'NETWORK':
      return ACCOUNT_NETWORK_MESSAGES[action];
    default:
      return ACCOUNT_ERROR_MESSAGES.unknown;
  }
}

const BY_SQLSTATE: Readonly<Record<string, AccountErrorCode>> = {
  MDV01: 'INVALID',
  MDA01: 'ADMIN_DEACTIVATED',
  MDA03: 'STATE_CHANGED',
  MDA04: 'ADMIN_ACCOUNT',
  MDA05: 'REAUTH_REQUIRED',
};

/** An RPC failure (update_my_profile, deactivate_my_account, request_my_deletion). */
export function accountErrorFromDb(error: DbError, action: AccountAction): AccountError {
  if (error.kind === 'network') return accountError('NETWORK', action);
  if (error.kind === 'auth') return accountError('SIGNED_OUT', action);
  return accountError(BY_SQLSTATE[error.code] ?? 'UNKNOWN', action);
}

const BY_GOTRUE: Readonly<Record<string, AccountErrorCode>> = {
  current_password_invalid: 'WRONG_PASSWORD',
  current_password_required: 'WRONG_PASSWORD',
  invalid_credentials: 'WRONG_PASSWORD',
  same_password: 'SAME_PASSWORD',
  reauthentication_needed: 'SMS_REQUIRED',
};

/** A GoTrue failure (the re-auth sign-in or updateUser). */
export function accountErrorFromAuth(error: unknown, action: AccountAction): AccountError {
  const raw = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (typeof raw === 'string' && raw in BY_GOTRUE) return accountError(BY_GOTRUE[raw], action);
  switch (authErrorCode(error)) {
    case 'INVALID_CREDENTIALS':
      return accountError('WRONG_PASSWORD', action);
    case 'WEAK_PASSWORD':
      return accountError('WEAK_PASSWORD', action);
    case 'RATE_LIMITED':
      return accountError('RATE_LIMITED', action);
    case 'ADMIN_DEACTIVATED':
      return accountError('ADMIN_DEACTIVATED', action);
    // The phone change (it-9 D9): the number is registered, the code is wrong or expired, or
    // the SMS could not be sent.
    case 'PHONE_TAKEN':
      return accountError('PHONE_TAKEN', action);
    case 'CODE_INVALID':
      return accountError('CODE_INVALID', action);
    case 'SMS_FAILED':
      return accountError('SMS_FAILED', action);
    case 'NETWORK':
      return accountError('NETWORK', action);
    default:
      return accountError('UNKNOWN', action);
  }
}
