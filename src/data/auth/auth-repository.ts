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
  resendCode(phone: string): Promise<Result<null, AuthErrorCode>>;
  signOut(): Promise<void>;
  getProfile(): Promise<AccountProfile | null>;
  reactivate(): Promise<Result<AccountProfile, AuthErrorCode>>;
  cancelDeletion(): Promise<Result<AccountProfile, AuthErrorCode>>;
}
