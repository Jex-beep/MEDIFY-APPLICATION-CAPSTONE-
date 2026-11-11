import type { Result } from '../types';

/** My Account (it-7 D2-D5). */
export type AccountErrorCode =
  | 'INVALID'
  | 'WRONG_PASSWORD'
  | 'SAME_PASSWORD'
  | 'WEAK_PASSWORD'
  | 'SMS_REQUIRED'
  | 'REAUTH_REQUIRED'
  | 'RATE_LIMITED'
  | 'STATE_CHANGED'
  | 'ADMIN_ACCOUNT'
  | 'ADMIN_DEACTIVATED'
  | 'SIGNED_OUT'
  | 'NETWORK'
  | 'UNKNOWN';

/** Which action failed: the network message says what may or may not have happened. */
export type AccountAction = 'details' | 'password' | 'deactivate' | 'delete';

export interface AccountDetails {
  displayName: string;
  email: string | null;
}

export type AccountResult<T> = Result<T, AccountErrorCode>;

export interface AccountRepository {
  /** update_my_profile. `email` is already trimmed and lower-cased, or null. */
  updateDetails(input: AccountDetails): Promise<AccountResult<AccountDetails>>;
  /** Checked by a fresh sign-in with the current password first (it-7 D4, C52). */
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<AccountResult<null>>;
  deactivate(): Promise<AccountResult<null>>;
  /** Signs in again with the password on a throwaway client, then asks for deletion (D4). */
  requestDeletion(password: string): Promise<AccountResult<{ deletionDueAt: Date | null }>>;
}
