import type { AccountProfile, AuthRepository, AuthSession } from '@/data/auth/auth-repository';
import type { OfflineHandle } from '@/data/offline/offline-sync';
import type { Hub } from '@/data/supabase/realtime-hub';
import { normalizePhMobile } from '@/lib/phone';

import type { AuthState } from './use-auth';

export const SIGNED_OUT: AuthState = {
  status: 'signedOut',
  profile: null,
  needsWelcome: false,
  pendingPhone: null,
  pendingName: null,
  isStatusPromptDismissed: false,
};

const DEFAULT_RETRY_MS = 1000;

export interface SessionDeps {
  auth: Pick<AuthRepository, 'getSession' | 'onSessionChange' | 'getProfile' | 'signOut'>;
  hub: Pick<Hub, 'start' | 'stop' | 'refreshAuth'>;
  onSignedOut(): void;
  setState(update: (prev: AuthState) => AuthState): void;
  retryDelayMs?: number;
  /** Offline mode (it-11 D8): the account's queue, and the account saved for an offline start. */
  offline?: Pick<OfflineHandle, 'bind' | 'savedAccount' | 'saveAccount'>;
}

const NO_OFFLINE: NonNullable<SessionDeps['offline']> = {
  bind: async () => undefined,
  savedAccount: async () => null,
  saveAccount: async () => undefined,
};

export interface SessionController {
  mount(): Promise<void>;
  retry(): Promise<void>;
  /**
   * The signed-in account's number changed and is verified (it-9 D9): remember it and restart
   * realtime once, so companion requests addressed to the new number arrive live.
   */
  setPhone(phone: string): void;
  dispose(): void;
}

const keepPending = (prev: AuthState): Pick<AuthState, 'pendingPhone' | 'pendingName'> => ({
  pendingPhone: prev.pendingPhone,
  pendingName: prev.pendingName,
});

/**
 * Session lifecycle for AuthProvider (it-5 D11, it-4 follow-ups 1-4). Pure apart from its
 * injected dependencies:
 *  1. one realtime join per auth event (the known phone is reused for the same user);
 *  2. a getSession error is never read as a sign-out (events are ignored; mount retries once,
 *     then shows the unavailable state);
 *  3. a generation counter drops any stale result after an await;
 *  4. a direct switch Y -> X clears Y's state and per-session data before entering X.
 */
export function createSessionController(deps: SessionDeps): SessionController {
  const { auth, hub, onSignedOut, setState } = deps;
  const offline = deps.offline ?? NO_OFFLINE;
  const retryMs = deps.retryDelayMs ?? DEFAULT_RETRY_MS;
  let current: string | null = null;
  let known: { userId: string; phone: string | null } | null = null;
  let generation = 0;
  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  const isStale = (gen: number) => gen !== generation || disposed;
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, retryMs));

  /** The account, retried once; null when it still cannot be loaded or became stale. */
  async function loadProfile(gen: number): Promise<AccountProfile | null> {
    const attempt = () => auth.getProfile().catch(() => null);
    const first = await attempt();
    if (first || isStale(gen)) return first;
    await wait();
    return isStale(gen) ? null : attempt();
  }

  function signOutLocally() {
    current = null;
    known = null;
    hub.stop();
    onSignedOut();
  }

  async function enter(session: AuthSession | null): Promise<void> {
    const gen = ++generation;
    if (!session) {
      signOutLocally();
      setState((prev) => ({ ...SIGNED_OUT, ...keepPending(prev) }));
      return;
    }
    const { userId } = session;
    const isNewUser = current !== userId;
    if (current && isNewUser) {
      // Y -> X: never show Y's profile with X's data.
      signOutLocally();
      setState((prev) => ({ ...SIGNED_OUT, ...keepPending(prev), status: 'loading' }));
    }
    current = userId;
    const knownPhone = known?.userId === userId ? known.phone : undefined;
    if (knownPhone !== undefined) hub.start(userId, knownPhone);
    const loaded = await loadProfile(gen);
    if (isStale(gen)) return;
    // Offline start (it-11 D8): only this session's own account, as saved on this phone.
    const saved = loaded ? null : await offline.savedAccount().catch(() => null);
    if (isStale(gen)) return;
    const profile = loaded ?? (saved?.id === userId ? saved : null);
    if (loaded) void offline.saveAccount(loaded);
    if (profile) void offline.bind(userId);
    // Requests addressed to this verified number arrive live too (it-4 D13).
    const phone = profile?.phone ? normalizePhMobile(profile.phone) : (knownPhone ?? null);
    hub.start(userId, phone);
    known = { userId, phone };
    if (profile?.state === 'adminDeactivated') {
      await auth.signOut();
      return;
    }
    // Never sign in with an unknown account state: the "alerts are off" banner depends on it.
    setState((prev) => ({
      ...prev,
      status: profile ? 'signedIn' : 'unavailable',
      profile,
      isOffline: profile !== null && loaded === null,
      isStatusPromptDismissed: isNewUser ? false : prev.isStatusPromptDismissed,
    }));
  }

  /**
   * The session itself cannot be read (an expired token and no network, it-11 D8): enter the
   * account saved on this phone, which exists only while that account is signed in here. The
   * next auth event (a refresh once online) replaces it with the real session or signs out.
   */
  async function enterSaved(gen: number): Promise<boolean> {
    const saved = await offline.savedAccount().catch(() => null);
    if (!saved || isStale(gen) || saved.state === 'adminDeactivated') return false;
    current = saved.id;
    void offline.bind(saved.id);
    setState((prev) => ({ ...prev, status: 'signedIn', profile: saved, isOffline: true, isStatusPromptDismissed: false }));
    return true;
  }

  /**
   * An auth event may come from ANOTHER tab (GoTrue broadcasts across tabs), carrying that
   * tab's account. Never trust the payload: re-read this tab's own session.
   */
  async function onEvent(): Promise<void> {
    if (disposed) return;
    let own: AuthSession | null;
    try {
      own = await auth.getSession();
    } catch {
      return; // A failed read (e.g. a refresh on a flaky network) is not a sign-out.
    }
    if (disposed) return;
    if (!own) return enter(null);
    // Put this tab's token back on the socket; the broadcast may have replaced it.
    if (own.userId === current) hub.refreshAuth();
    return enter(own);
  }

  async function mount(): Promise<void> {
    const gen = ++generation;
    if (!unsubscribe) {
      // GoTrue warns against awaiting other auth calls inside its callback, so defer.
      unsubscribe = auth.onSessionChange(() => {
        setTimeout(() => void onEvent(), 0);
      });
    }
    let session: AuthSession | null;
    try {
      session = await auth.getSession();
    } catch {
      await wait();
      if (isStale(gen)) return;
      try {
        session = await auth.getSession();
      } catch {
        if (isStale(gen) || (await enterSaved(gen))) return;
        if (!isStale(gen)) setState((prev) => ({ ...prev, status: 'unavailable', profile: null }));
        return;
      }
    }
    if (isStale(gen)) return;
    await enter(session);
  }

  return {
    mount,
    retry: () => mount(),
    setPhone: (phone) => {
      const next = normalizePhMobile(phone);
      if (disposed || !current || !next || (known?.userId === current && known.phone === next)) return;
      known = { userId: current, phone: next };
      // The hub ignores a start with the same user and number, so this joins at most once.
      hub.start(current, next);
    },
    dispose: () => {
      disposed = true;
      unsubscribe?.();
      unsubscribe = null;
      hub.stop();
    },
  };
}
