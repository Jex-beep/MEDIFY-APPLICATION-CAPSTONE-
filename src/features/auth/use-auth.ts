import { createContext, useContext } from 'react';

import type { AccountProfile, AuthErrorCode, AuthSession } from '@/data/auth/auth-repository';
import type { Result } from '@/data/types';
import type { SignedOutNotice } from '@/domain/account-copy';

/** 'unavailable': signed in, but the account could not be loaded (never treated as active). */
export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'unavailable';

export interface AuthState {
  status: AuthStatus;
  profile: AccountProfile | null;
  /** True from a confirmed number until "Go to Today" (the welcome screen, mockup 147). */
  needsWelcome: boolean;
  /** The number being confirmed. Held here, never in the URL. */
  pendingPhone: string | null;
  pendingName: string | null;
  /** The status prompt (145/169) is shown once per session; "Not now" leaves the banner. */
  isStatusPromptDismissed: boolean;
  /**
   * The account was entered from the copy saved on this phone because Medify could not be
   * reached (it-11 D8, an offline start). Cleared by the next successful load.
   */
  isOffline?: boolean;
}

export interface AuthContextValue extends AuthState {
  signIn(input: { phone: string; password: string; remember: boolean }): Promise<Result<AuthSession, AuthErrorCode>>;
  signUp(input: { name: string; phone: string; password: string }): Promise<Result<{ phone: string }, AuthErrorCode>>;
  verifyPhone(code: string): Promise<Result<AuthSession, AuthErrorCode>>;
  resendCode(phone?: string): Promise<Result<null, AuthErrorCode>>;
  /** "Wrong number? Change it": back to Create account with the name and number kept. */
  changeNumber(): void;
  /** Number not confirmed at sign-in: remember it (and, in memory only, the password) for the code screen. */
  setPendingPhone(phone: string, password?: string): void;
  /** Set when the code-only session could not be replaced by a password session (it-7 review). */
  sessionWarning: string | null;
  finishWelcome(): void;
  signOut(): Promise<void>;
  /**
   * Before the sign-out dialog signs out (it-11 D8): tries to send what waits on this phone,
   * then resolves to how many confirmations still wait (0 on the web and in mock mode).
   */
  prepareSignOut(): Promise<number>;
  reactivate(): Promise<Result<AccountProfile, AuthErrorCode>>;
  cancelDeletion(): Promise<Result<AccountProfile, AuthErrorCode>>;
  dismissStatusPrompt(): void;
  /** From the 'unavailable' state: load the account again. */
  retryProfile(): Promise<void>;
  /** Why the person was signed out from My Account (it-7 D5). In memory only, never in a URL. */
  signedOutNotice: SignedOutNotice | null;
  /** Signs out after deactivating or asking for deletion, and keeps the notice for Log in. */
  endSession(notice: SignedOutNotice): Promise<void>;
  clearSignedOutNotice(): void;
  /**
   * Saved details from My Account, so the header name updates at once. A changed `phone`
   * (E.164, it-9 D9) also restarts realtime, so requests sent to the new number arrive live.
   */
  updateProfile(change: Partial<Pick<AccountProfile, 'displayName' | 'email' | 'phone'>>): void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
