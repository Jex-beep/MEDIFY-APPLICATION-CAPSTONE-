import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { authRepository, realtime, sessionHooks } from '@/data';
import type { AccountProfile } from '@/data/auth/auth-repository';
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

/** Session, profile and the sign-up flow for the whole app (plan D11). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ...SIGNED_OUT, status: 'loading' });
  const controller = useRef<SessionController | null>(null);

  useEffect(() => {
    // Session lifecycle (it-5 D11): one join per auth event, errors are not sign-outs,
    // stale results are dropped, and a direct account switch clears the previous account.
    const session = createSessionController({
      auth: authRepository,
      hub: realtime,
      onSignedOut: sessionHooks.onSignedOut,
      setState,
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
        onForeground: () => realtime.emit(),
        startAutoRefresh: sessionHooks.autoRefresh.start,
        stopAutoRefresh: sessionHooks.autoRefresh.stop,
      },
    );
    return () => {
      session.dispose();
      stopLifecycle();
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
      await controller.current?.retry();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
