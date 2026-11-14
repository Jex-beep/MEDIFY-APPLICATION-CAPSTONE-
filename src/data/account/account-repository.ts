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
  /** Changing the number (it-9 D9). */
  | 'PHONE_TAKEN'
  | 'SAME_PHONE'
  | 'CODE_INVALID'
  | 'SMS_FAILED'
  | 'SIGNED_OUT'
  | 'NETWORK'
  | 'UNKNOWN';

/** Which action failed: the network message says what may or may not have happened. */
export type AccountAction = 'details' | 'password' | 'deactivate' | 'delete' | 'phone';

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
  /**
   * Changing the mobile number (it-9 D9), step 1: checks the password with a fresh sign-in,
   * then asks the auth service to text a code to the new number. The number does not change
   * until that code is confirmed. `phone` in the answer is E.164.
   */
  requestPhoneChange(input: { password: string; newPhone: string }): Promise<AccountResult<{ phone: string }>>;
  /** Step 2: the code sent to the new number. Only now does the number change. */
  confirmPhoneChange(input: { newPhone: string; code: string }): Promise<AccountResult<{ phone: string }>>;
  resendPhoneChange(newPhone: string): Promise<AccountResult<null>>;
}
