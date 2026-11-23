import { AUTH_ERROR_MESSAGES } from './auth-errors';
import type { PasswordResetErrorCode, PasswordResetStep, ResetResult } from './password-reset-repository';

/**
 * Plain-language reset messages (it-16 D2). None of them says whether a number has a Medify
 * account (C106). No GoTrue code is ever shown.
 */
export const RESET_MESSAGES: Readonly<Record<PasswordResetErrorCode, string>> = {
  CODE_INVALID: 'That code is not right, or it has expired. Check the text message, or send a new code.',
  WEAK_PASSWORD: AUTH_ERROR_MESSAGES.WEAK_PASSWORD.title,
  SAME_PASSWORD: 'Choose a new password that is different from your old one.',
  RATE_LIMITED: AUTH_ERROR_MESSAGES.RATE_LIMITED.title,
  ADMIN_DEACTIVATED:
    "This account was deactivated by an administrator, so its password can't be reset. Contact the Medify administrator.",
  NO_CODE_SESSION: "Your code has expired. Start again and we'll text you a new code.",
  NETWORK: AUTH_ERROR_MESSAGES.NETWORK.title,
  UNKNOWN: AUTH_ERROR_MESSAGES.UNKNOWN.title,
};

/** While saving, the answer may be lost after the change: never claim nothing happened. */
const PASSWORD_NETWORK_MESSAGE =
  'We could not reach Medify, so we cannot tell whether your password was changed. Check your connection, then try signing in with your new password.';

const BY_CODE: Readonly<Record<string, PasswordResetErrorCode>> = {
  // GoTrue uses otp_expired for wrong and expired codes alike.
  otp_expired: 'CODE_INVALID',
  weak_password: 'WEAK_PASSWORD',
  same_password: 'SAME_PASSWORD',
  over_sms_send_rate_limit: 'RATE_LIMITED',
  over_request_rate_limit: 'RATE_LIMITED',
  user_banned: 'ADMIN_DEACTIVATED',
  session_not_found: 'NO_CODE_SESSION',
  session_expired: 'NO_CODE_SESSION',
  reauthentication_needed: 'NO_CODE_SESSION',
};

export function resetErrorCode(error: unknown): PasswordResetErrorCode {
  if (typeof error !== 'object' || error === null) return 'UNKNOWN';
  const { code, name, message, status } = error as { code?: unknown; name?: unknown; message?: unknown; status?: unknown };
  if (typeof code === 'string' && code in BY_CODE) return BY_CODE[code];
  const text = typeof message === 'string' ? message : '';
  if (name === 'AuthRetryableFetchError' || status === 0 || /failed to fetch|network/i.test(text)) return 'NETWORK';
  return 'UNKNOWN';
}

export function resetMessage(code: PasswordResetErrorCode, step: PasswordResetStep): string {
  return code === 'NETWORK' && step === 'password' ? PASSWORD_NETWORK_MESSAGE : RESET_MESSAGES[code];
}

export function resetError<T>(code: PasswordResetErrorCode, step: PasswordResetStep): ResetResult<T> {
  return { ok: false, error: { code, message: resetMessage(code, step) } };
}
