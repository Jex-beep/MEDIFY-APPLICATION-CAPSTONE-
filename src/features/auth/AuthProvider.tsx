import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { authRepository, realtime, sessionHooks } from '@/data';
import type { AccountProfile, AuthSession } from '@/data/auth/auth-repository';
import { normalizePhMobile } from '@/lib/phone';
import { watchAppLifecycle } from '@/lib/supabase/app-lifecycle';

import { AuthContext, type AuthContextValue, type AuthState } from './use-auth';

const SIGNED_OUT: AuthState = {
  status: 'signedOut',
  profile: null,
  needsWelcome: false,
  pendingPhone: null,
  pendingName: null,
  isStatusPromptDismissed: false,
};

const PROFILE_RETRY_MS = 1000;

/** The account, retried once; null when it still cannot be loaded. */
async function loadProfile(): Promise<AccountProfile | null> {
  const attempt = () => authRepository.getProfile().catch(() => null);
  const first = await attempt();
  if (first) return first;
  await new Promise((resolve) => setTimeout(resolve, PROFILE_RETRY_MS));
  return attempt();
}

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
  } catch {
    return 'Asia/Manila';
  }
}

/** Session, profile and the sign-up flow for the whole app (plan D11). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ...SIGNED_OUT, status: 'loading' });
  const userId = useRef<string | null>(null);

  useEffect(() => {
    let isStale = false;
    const enter = async (session: AuthSession | null) => {
      if (!session) {
        userId.current = null;
        realtime.stop();
        sessionHooks.onSignedOut();
        if (!isStale) setState((prev) => ({ ...SIGNED_OUT, pendingPhone: prev.pendingPhone, pendingName: prev.pendingName }));
        return;
      }
      const isNewUser = userId.current !== session.userId;
      userId.current = session.userId;
      realtime.start(session.userId);
      const profile = await loadProfile();
      if (isStale) return;
      // Requests addressed to this verified number arrive live too (it-4 D13).
      if (profile?.phone) realtime.start(session.userId, normalizePhMobile(profile.phone));
      if (profile?.state === 'adminDeactivated') {
        await authRepository.signOut();
        return;
      }
      // Never sign in with an unknown account state: the "alerts are off" banner depends on it.
      setState((prev) => ({
        ...prev,
        status: profile ? 'signedIn' : 'unavailable',
        profile,
        isStatusPromptDismissed: isNewUser ? false : prev.isStatusPromptDismissed,
      }));
    };
    authRepository.getSession().then(enter, () => enter(null));
    // GoTrue warns against awaiting other auth calls inside its callback, so defer the work.
    // The event may come from ANOTHER tab (GoTrue broadcasts auth events across tabs of one
    // origin), carrying that tab's account. Tabs keep their own session when "Remember me" is
    // off, so never trust the payload: re-read this tab's session, and put this tab's token
    // back on the realtime socket (the broadcast also replaced it there).
    const unsubscribe = authRepository.onSessionChange(() => {
      setTimeout(() => {
        authRepository
          .getSession()
          .catch(() => null)
          .then((own) => {
            realtime.refreshAuth();
            return enter(own);
          });
      }, 0);
    });
    const stopLifecycle = watchAppLifecycle(
      {
        platform: Platform.OS === 'web' ? 'web' : 'native',
        appState: AppState,
        document: typeof document === 'undefined' ? undefined : document,
      },
      {
        onForeground: () => realtime.emit(),
        startAutoRefresh: sessionHooks.autoRefresh.start,
        stopAutoRefresh: sessionHooks.autoRefresh.stop,
      },
    );
    return () => {
      isStale = true;
      unsubscribe();
      stopLifecycle();
      realtime.stop();
    };
  }, []);

  const withProfile = (profile: AccountProfile) => setState((prev) => ({ ...prev, profile }));

  const value: AuthContextValue = {
    ...state,
    signIn: (input) => authRepository.signIn(input),
    signUp: async (input) => {
      const result = await authRepository.signUp({ ...input, timezone: deviceTimezone() });
      if (result.ok) {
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
      if (!result.ok) setState((prev) => ({ ...prev, needsWelcome: false }));
      return result;
    },
    resendCode: (phone) => {
      const target = phone ?? state.pendingPhone;
      return target
        ? authRepository.resendCode(target)
        : Promise.resolve({ ok: false, error: { code: 'UNKNOWN', message: 'UNKNOWN' } });
    },
    changeNumber: () => setState((prev) => ({ ...prev, needsWelcome: false })),
    setPendingPhone: (phone) => setState((prev) => ({ ...prev, pendingPhone: phone })),
    finishWelcome: () =>
      setState((prev) => ({ ...prev, needsWelcome: false, pendingPhone: null, pendingName: null })),
    signOut: async () => {
      await authRepository.signOut();
      realtime.stop();
      sessionHooks.onSignedOut();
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
      const profile = await loadProfile();
      if (profile?.state === 'adminDeactivated') {
        await authRepository.signOut();
        return;
      }
      if (profile) setState((prev) => ({ ...prev, status: 'signedIn', profile }));
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
