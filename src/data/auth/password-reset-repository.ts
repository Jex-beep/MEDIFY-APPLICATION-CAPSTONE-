import type { Result } from '../types';

/**
 * "Forgot password?" (it-16 D1-D3): a code texted by the sign-in service, then a new password.
 * Everything runs on a second, in-memory client, so the app's own session never sees the code
 * session; the person then signs in with the new password in the ordinary way. The password
 * is sent only to the sign-in service, never to a Medify database function or the server.
 */
export type PasswordResetErrorCode =
  | 'CODE_INVALID'
  | 'WEAK_PASSWORD'
  | 'SAME_PASSWORD'
  | 'RATE_LIMITED'
  | 'ADMIN_DEACTIVATED'
  /** No verified code is held (never verified, cancelled, or the app was closed). */
  | 'NO_CODE_SESSION'
  | 'NETWORK'
  | 'UNKNOWN';

export type PasswordResetStep = 'request' | 'verify' | 'password';

export type ResetResult<T> = Result<T, PasswordResetErrorCode>;

export interface PasswordResetRepository {
  /**
   * Asks for a code. Ok for every well-formed number, registered or not, so the answer never
   * tells whether a number has a Medify account (C106).
   */
  requestCode(phone: string): Promise<ResetResult<null>>;
  /** Checks the code and keeps its session in memory for `setPassword`. */
  verifyCode(phone: string, code: string): Promise<ResetResult<null>>;
  /**
   * Sets the new password, then ends every session of the account on every device. Ok gives
   * the number (E.164) to sign in with.
   */
  setPassword(password: string): Promise<ResetResult<{ phone: string }>>;
  /** Drops any code session. Safe to call at any time. */
  cancel(): Promise<void>;
}
