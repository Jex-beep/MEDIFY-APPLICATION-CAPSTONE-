import type { AuthErrorCode } from './auth-repository';

/** Plain-language auth messages (plan D12). A heading and an optional second line. */
export interface AuthMessage {
  title: string;
  body?: string;
}

export const AUTH_ERROR_MESSAGES: Readonly<Record<AuthErrorCode, AuthMessage>> = {
  INVALID_CREDENTIALS: {
    title: 'Those details do not match an account.',
    body: 'Check the number and try the password again.',
  },
  PHONE_NOT_CONFIRMED: { title: 'This number is not confirmed yet. We sent you a new code.' },
  PHONE_TAKEN: { title: 'This number already has a Medify account. Sign in instead.' },
  WEAK_PASSWORD: { title: 'Use at least 8 characters for your password.' },
  CODE_INVALID: {
    title: 'That code is not right or has expired. Check the SMS, or send a new code.',
  },
  RATE_LIMITED: { title: 'Too many tries. Wait a minute, then try again.' },
  SMS_FAILED: { title: 'We could not send the SMS. Check the number and try again.' },
  ADMIN_DEACTIVATED: {
    title: 'This account was deactivated by an administrator.',
    body: "Signing in can't reactivate it. Contact the Medify administrator.",
  },
  NETWORK: { title: 'We could not reach Medify. Check your internet connection and try again.' },
  UNKNOWN: { title: 'Something went wrong on our side. Try again in a moment.' },
};

const BY_CODE: Readonly<Record<string, AuthErrorCode>> = {
  invalid_credentials: 'INVALID_CREDENTIALS',
  phone_not_confirmed: 'PHONE_NOT_CONFIRMED',
  phone_exists: 'PHONE_TAKEN',
  user_already_exists: 'PHONE_TAKEN',
  weak_password: 'WEAK_PASSWORD',
  // GoTrue uses otp_expired for wrong and expired codes alike.
  otp_expired: 'CODE_INVALID',
  over_sms_send_rate_limit: 'RATE_LIMITED',
  over_request_rate_limit: 'RATE_LIMITED',
  sms_send_failed: 'SMS_FAILED',
  // it-7 D6: an administrator's deactivation also bans the account in GoTrue (146 message).
  user_banned: 'ADMIN_DEACTIVATED',
};

interface AuthErrorLike {
  code?: unknown;
  status?: unknown;
  message?: unknown;
  name?: unknown;
}

/** GoTrue error → code, by `error.code` first, then by status and message. */
export function authErrorCode(error: unknown): AuthErrorCode {
  if (typeof error !== 'object' || error === null) return 'UNKNOWN';
  const { code, status, message, name } = error as AuthErrorLike;
  if (typeof code === 'string' && code in BY_CODE) return BY_CODE[code];
  const text = typeof message === 'string' ? message : '';
  if (name === 'AuthRetryableFetchError' || status === 0 || /failed to fetch|network/i.test(text)) {
    return 'NETWORK';
  }
  if (status === 429) return 'RATE_LIMITED';
  if (/invalid login credentials/i.test(text)) return 'INVALID_CREDENTIALS';
  if (/expired|invalid.*(otp|token)/i.test(text)) return 'CODE_INVALID';
  return 'UNKNOWN';
}
