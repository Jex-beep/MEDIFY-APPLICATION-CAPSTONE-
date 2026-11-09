import { createContext, useContext } from 'react';

import type { AccountProfile, AuthErrorCode, AuthSession } from '@/data/auth/auth-repository';
import type { Result } from '@/data/types';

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
}

export interface AuthContextValue extends AuthState {
  signIn(input: { phone: string; password: string; remember: boolean }): Promise<Result<AuthSession, AuthErrorCode>>;
  signUp(input: { name: string; phone: string; password: string }): Promise<Result<{ phone: string }, AuthErrorCode>>;
  verifyPhone(code: string): Promise<Result<AuthSession, AuthErrorCode>>;
  resendCode(phone?: string): Promise<Result<null, AuthErrorCode>>;
  /** "Wrong number? Change it": back to Create account with the name and number kept. */
  changeNumber(): void;
  /** Number not confirmed at sign-in: remember it for the code screen. */
  setPendingPhone(phone: string): void;
  finishWelcome(): void;
  signOut(): Promise<void>;
  reactivate(): Promise<Result<AccountProfile, AuthErrorCode>>;
  cancelDeletion(): Promise<Result<AccountProfile, AuthErrorCode>>;
  dismissStatusPrompt(): void;
  /** From the 'unavailable' state: load the account again. */
  retryProfile(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
