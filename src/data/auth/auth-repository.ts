import type { Result } from '../types';

/** Account sign-in and status (plan D11; FR-01, FR-02, FR-05). */
export type AccountState = 'active' | 'deactivated' | 'deletionRequested' | 'adminDeactivated';

export interface AccountProfile {
  id: string;
  displayName: string;
  /** E.164, e.g. "+639175550134". */
  phone: string | null;
  state: AccountState;
  deletionDueAt: Date | null;
  /** FR-03 optional email (it-7 D2); never used for sign-in, prompts or alerts. */
  email: string | null;
  /** From the admins table (it-7 D1). Fails closed: false unless the row is there. */
  isAdmin: boolean;
  /** IANA zone the server schedules doses in (it-8 D1), or null when unknown. */
  timezone: string | null;
  /**
   * Deactivated accounts only (it-16 D9): the calendar day ("yyyy-mm-dd", the account's time
   * zone) after which the account may be permanently deleted, as the 30-day warning states it.
   * Null (or absent) when there is no such day or it could not be read.
   */
  keepUntil?: string | null;
}

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'PHONE_NOT_CONFIRMED'
  | 'PHONE_TAKEN'
  | 'WEAK_PASSWORD'
  | 'CODE_INVALID'
  | 'RATE_LIMITED'
  | 'SMS_FAILED'
  | 'ADMIN_DEACTIVATED'
  | 'NETWORK'
  | 'UNKNOWN';

export interface AuthSession {
  userId: string;
}

export interface AuthRepository {
  getSession(): Promise<AuthSession | null>;
  onSessionChange(listener: (session: AuthSession | null) => void): () => void;
  signIn(input: { phone: string; password: string; remember: boolean }): Promise<Result<AuthSession, AuthErrorCode>>;
  signUp(input: { name: string; phone: string; password: string; timezone: string }): Promise<Result<{ phone: string }, AuthErrorCode>>;
  verifyPhone(phone: string, code: string): Promise<Result<AuthSession, AuthErrorCode>>;
  /**
   * Right after the SMS code (it-7 review): signs in again with the password, then ends every
   * other session, so the code-only session (which GoTrue lets change the password without the
   * current one) does not live on. True when both steps worked.
   */
  replaceCodeSession(phone: string, password: string): Promise<boolean>;
  resendCode(phone: string): Promise<Result<null, AuthErrorCode>>;
  signOut(): Promise<void>;
  getProfile(): Promise<AccountProfile | null>;
  reactivate(): Promise<Result<AccountProfile, AuthErrorCode>>;
  cancelDeletion(): Promise<Result<AccountProfile, AuthErrorCode>>;
}
