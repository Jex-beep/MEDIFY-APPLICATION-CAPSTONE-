import { AUTH_ERROR_MESSAGES, authErrorCode } from '../auth/auth-errors';
import type { DbError } from '../supabase/gateway';
import { RPC_MESSAGES, type PlainError } from '../supabase/rpc-errors';

import type { AccountAction, AccountErrorCode } from './account-repository';

/** Plain-language My Account errors (it-7 D8). No SQLSTATE or GoTrue code is ever shown. */
export const ACCOUNT_ERROR_MESSAGES = {
  invalid: 'Check your name and email address, then save again.',
  wrongPasswordDelete: 'That password is not right. Try again.',
  wrongPasswordChange: 'That is not your current password. Try again.',
  samePassword: 'Choose a new password that is different from your current one.',
  weakPassword: AUTH_ERROR_MESSAGES.WEAK_PASSWORD.title,
  smsRequired: 'Changing your password needs a code by SMS, which this version cannot send yet.',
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
};

export type AccountError = PlainError<AccountErrorCode>;

export function accountError(code: AccountErrorCode, action: AccountAction): AccountError {
  return { code, message: accountMessage(code, action) };
}

export function accountMessage(code: AccountErrorCode, action: AccountAction): string {
  switch (code) {
    case 'INVALID':
      return ACCOUNT_ERROR_MESSAGES.invalid;
    case 'WRONG_PASSWORD':
      return action === 'delete' ? ACCOUNT_ERROR_MESSAGES.wrongPasswordDelete : ACCOUNT_ERROR_MESSAGES.wrongPasswordChange;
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
    case 'NETWORK':
      return accountError('NETWORK', action);
    default:
      return accountError('UNKNOWN', action);
  }
}
