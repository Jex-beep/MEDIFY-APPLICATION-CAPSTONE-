import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { authRepository, offline, realtime, sessionHooks } from '@/data';
import type { AccountProfile } from '@/data/auth/auth-repository';
import type { SignedOutNotice } from '@/domain/account-copy';
import { reminders } from '@/features/reminders/reminders';
import { watchAppLifecycle } from '@/lib/supabase/app-lifecycle';

import { createSessionController, SIGNED_OUT, type SessionController } from './session-controller';
import { AuthContext, type AuthContextValue, type AuthState } from './use-auth';

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
  } catch {
    return 'Asia/Manila';
  }
}

/**
 * Leaving an account (sign-out, a switch to another account, deactivation, a deletion request)
 * also removes every dose reminder from this phone (it-10 D5), and the saved Today list and
 * account (it-11 D8): none may fire for, or be seen by, the next person. The account's waiting
 * confirmations stay on this phone under that account only, to be sent when it signs in again.
 */
function leaveAccount(): void {
  sessionHooks.onSignedOut();
  void reminders.clear();
  void offline.leave();
}

export const SESSION_WARNING =
  'Your number is confirmed. To finish protecting your account, sign out and sign in again with your password.';

/** Session, profile and the sign-up flow for the whole app (plan D11). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ...SIGNED_OUT, status: 'loading' });
  const [signedOutNotice, setSignedOutNotice] = useState<SignedOutNotice | null>(null);
  const [sessionWarning, setSessionWarning] = useState<string | null>(null);
  const controller = useRef<SessionController | null>(null);
  // The password typed at sign-up (or at a sign-in that needs the code), held only until the
  // number is confirmed, so the code-only session can be replaced by a password one. A ref:
  // never React state, never storage, never a URL (it-7 review).
  const pendingPassword = useRef<string | null>(null);

  useEffect(() => {
    // Session lifecycle (it-5 D11): one join per auth event, errors are not sign-outs,
    // stale results are dropped, and a direct account switch clears the previous account.
    const session = createSessionController({
      auth: authRepository,
      hub: realtime,
      onSignedOut: leaveAccount,
      setState,
      offline,
    });
    controller.current = session;
    void session.mount();
    const stopLifecycle = watchAppLifecycle(
      {
        platform: Platform.OS === 'web' ? 'web' : 'native',
        appState: AppState,
        document: typeof document === 'undefined' ? undefined : document,
      },
      {
        onForeground: () => {
          realtime.emit();
          offline.syncNow();
        },
        startAutoRefresh: sessionHooks.autoRefresh.start,
        stopAutoRefresh: sessionHooks.autoRefresh.stop,
      },
    );
    return () => {
      pendingPassword.current = null;
      session.dispose();
      stopLifecycle();
    };
  }, []);

  const withProfile = (profile: AccountProfile) => setState((prev) => ({ ...prev, profile }));

  const signOut = async () => {
    await authRepository.signOut();
    realtime.stop();
    leaveAccount();
  };

  const value: AuthContextValue = {
    ...state,
    signedOutNotice,
    signIn: (input) => authRepository.signIn(input),
    signUp: async (input) => {
      const result = await authRepository.signUp({ ...input, timezone: deviceTimezone() });
      if (result.ok) {
        pendingPassword.current = input.password;
        setState((prev) => ({ ...prev, pendingPhone: input.phone, pendingName: input.name.trim() }));
      }
      return result;
    },
    verifyPhone: async (code) => {
      const phone = state.pendingPhone;
      if (!phone) return { ok: false, error: { code: 'CODE_INVALID', message: 'CODE_INVALID' } };
      // Set before the session arrives, so the guard sends the person to the welcome screen.
      setState((prev) => ({ ...prev, needsWelcome: true }));
      const result = await authRepository.verifyPhone(phone, code);
      if (!result.ok) {
        setState((prev) => ({ ...prev, needsWelcome: false }));
        return result;
      }
      // The code-only session could change the password without the current one: sign in again
      // with the password and end the code session. Sign-up still succeeds if this fails.
      const password = pendingPassword.current;
      pendingPassword.current = null;
      const isReplaced = password ? await authRepository.replaceCodeSession(phone, password) : false;
      setSessionWarning(isReplaced ? null : SESSION_WARNING);
      return result;
    },
    resendCode: (phone) => {
      const target = phone ?? state.pendingPhone;
      return target
        ? authRepository.resendCode(target)
        : Promise.resolve({ ok: false, error: { code: 'UNKNOWN', message: 'UNKNOWN' } });
    },
    changeNumber: () => {
      pendingPassword.current = null;
      setState((prev) => ({ ...prev, needsWelcome: false }));
    },
    setPendingPhone: (phone, password) => {
      pendingPassword.current = password ?? null;
      setState((prev) => ({ ...prev, pendingPhone: phone }));
    },
    finishWelcome: () => {
      setSessionWarning(null);
      setState((prev) => ({ ...prev, needsWelcome: false, pendingPhone: null, pendingName: null }));
    },
    sessionWarning,
    signOut,
    prepareSignOut: () => offline.prepareSignOut(),
    endSession: async (notice) => {
      // A deletion request leaves nothing of the account on this phone, its queue included.
      if (notice.kind === 'deletionRequested' && state.profile) await offline.purge(state.profile.id);
      await signOut();
      // Only a real sign-out gets the notice; otherwise the account page reloads its state.
      const remaining = await authRepository.getSession().catch(() => ({ userId: 'unknown' }));
      if (remaining === null) setSignedOutNotice(notice);
      // Re-reads this tab's session: signed out on Supabase; in mock mode (no sign-out) the
      // changed account state, so the it-3 banner shows.
      await controller.current?.retry();
    },
    clearSignedOutNotice: () => setSignedOutNotice(null),
    updateProfile: (change) => {
      setState((prev) => (prev.profile ? { ...prev, profile: { ...prev.profile, ...change } } : prev));
      // A verified new number (it-9 D9): requests addressed to it must arrive live.
      if (change.phone) controller.current?.setPhone(change.phone);
    },
    reactivate: async () => {
      const result = await authRepository.reactivate();
      if (result.ok) withProfile(result.data);
      return result;
    },
    cancelDeletion: async () => {
      const result = await authRepository.cancelDeletion();
      if (result.ok) withProfile(result.data);
      return result;
    },
    dismissStatusPrompt: () => setState((prev) => ({ ...prev, isStatusPromptDismissed: true })),
    retryProfile: async () => {
      await controller.current?.retry();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
