import type { AccountProfile, AuthSession } from '@/data/auth/auth-repository';
import { RealtimeHub, type ChannelLike, type RealtimeClientLike } from '@/data/supabase/realtime-hub';

import { createSessionController, SIGNED_OUT, type SessionDeps } from './session-controller';
import type { AuthState } from './use-auth';

const profile = (id: string, phone = '+639170000001'): AccountProfile => ({
  id,
  displayName: id,
  phone,
  state: 'active',
  deletionDueAt: null,
});

/** Counts realtime joins: one channel() per join. */
function countingHub() {
  let joins = 0;
  const client: RealtimeClientLike = {
    channel() {
      joins += 1;
      const channel: ChannelLike = { on: () => channel, subscribe: () => undefined };
      return channel;
    },
    removeChannel: () => undefined,
  };
  return { hub: new RealtimeHub(() => client), joins: () => joins };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(overrides: Partial<SessionDeps['auth']> = {}) {
  let listener: (() => void) | null = null;
  let session: AuthSession | null = { userId: 'Y' };
  const { hub, joins } = countingHub();
  const calls: string[] = [];
  const states: AuthState[] = [];
  let state: AuthState = { ...SIGNED_OUT, status: 'loading' };
  const spyHub = {
    start: jest.fn((id: string, phone?: string | null) => {
      calls.push(`start:${id}`);
      hub.start(id, phone);
    }),
    stop: jest.fn(() => {
      calls.push('stop');
      hub.stop();
    }),
    refreshAuth: jest.fn(() => hub.refreshAuth()),
  };
  const auth: SessionDeps['auth'] = {
    getSession: jest.fn(async () => session),
    onSessionChange: jest.fn((l: (s: AuthSession | null) => void) => {
      listener = () => l(null);
      return () => undefined;
    }),
    getProfile: jest.fn(async () => (session ? profile(session.userId) : null)),
    signOut: jest.fn(async () => undefined),
    ...overrides,
  };
  const onSignedOut = jest.fn(() => calls.push('onSignedOut'));
  const controller = createSessionController({
    auth,
    hub: spyHub,
    onSignedOut,
    retryDelayMs: 0,
    setState: (update) => {
      state = update(state);
      states.push(state);
    },
  });
  const fire = async () => {
    listener?.();
    await flush();
    await flush();
    await flush();
  };
  return {
    controller,
    auth,
    spyHub,
    onSignedOut,
    calls,
    states,
    joins,
    fire,
    state: () => state,
    setSession: (s: AuthSession | null) => {
      session = s;
    },
  };
}

describe('session controller (it-5 D11)', () => {
  it('mount for a known user joins realtime exactly once, with the phone', async () => {
    const t = setup();
    await t.controller.mount();
    expect(t.joins()).toBe(1);
    expect(t.spyHub.start).toHaveBeenLastCalledWith('Y', '+639170000001');
    expect(t.state().status).toBe('signedIn');
  });

  it('an auth event for the same user adds exactly one join', async () => {
    const t = setup();
    await t.controller.mount();
    await t.fire();
    expect(t.joins()).toBe(2);
    expect(t.spyHub.refreshAuth).toHaveBeenCalledTimes(1);
  });

  it('an event with no session signs out once and does not refresh the socket', async () => {
    const t = setup();
    await t.controller.mount();
    t.setSession(null);
    await t.fire();
    expect(t.spyHub.refreshAuth).not.toHaveBeenCalled();
    expect(t.onSignedOut).toHaveBeenCalledTimes(1);
    expect(t.state().status).toBe('signedOut');
  });

  it('a getSession error on an event changes nothing', async () => {
    const t = setup();
    await t.controller.mount();
    const before = t.state();
    (t.auth.getSession as jest.Mock).mockRejectedValueOnce(new Error('fetch failed'));
    await t.fire();
    expect(t.state()).toBe(before);
    expect(t.onSignedOut).not.toHaveBeenCalled();
    expect(t.spyHub.stop).not.toHaveBeenCalled();
  });

  it('mount failing twice shows unavailable; retry() then signs in', async () => {
    const t = setup();
    (t.auth.getSession as jest.Mock)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'));
    await t.controller.mount();
    expect(t.state().status).toBe('unavailable');
    await t.controller.retry();
    expect(t.state().status).toBe('signedIn');
    expect(t.state().profile?.id).toBe('Y');
  });

  it('overlapping enters: a slower first profile never applies', async () => {
    let releaseFirst: (p: AccountProfile) => void = () => undefined;
    const t = setup();
    (t.auth.getProfile as jest.Mock)
      .mockImplementationOnce(() => new Promise<AccountProfile>((resolve) => (releaseFirst = resolve)))
      .mockImplementationOnce(async () => profile('Y', '+639170000002'));
    const first = t.controller.mount();
    await flush();
    await t.fire(); // second enter for the same user resolves first
    const settled = t.states.length;
    releaseFirst(profile('Y', '+639170000009'));
    await first;
    expect(t.states.length).toBe(settled);
    expect(t.state().profile?.phone).toBe('+639170000002');
  });

  it('Y -> X: clears Y and signs out its session data before starting X', async () => {
    const t = setup();
    await t.controller.mount();
    t.calls.length = 0;
    t.setSession({ userId: 'X' });
    await t.fire();
    const signedOutAt = t.calls.indexOf('onSignedOut');
    expect(signedOutAt).toBeGreaterThanOrEqual(0);
    expect(signedOutAt).toBeLessThan(t.calls.indexOf('start:X'));
    expect(t.states.some((s) => s.status === 'loading' && s.profile === null)).toBe(true);
    expect(t.state().profile?.id).toBe('X');
    expect(t.state().isStatusPromptDismissed).toBe(false);
  });

  it('an admin-deactivated account is signed out instead of entering', async () => {
    const t = setup({ getProfile: jest.fn(async () => ({ ...profile('Y'), state: 'adminDeactivated' as const })) });
    await t.controller.mount();
    expect(t.auth.signOut).toHaveBeenCalledTimes(1);
    expect(t.state().status).toBe('loading');
  });

  it('a profile that fails twice is unavailable, never active', async () => {
    const t = setup({ getProfile: jest.fn(async () => null) });
    await t.controller.mount();
    expect(t.state().status).toBe('unavailable');
  });

  it('no setState after dispose', async () => {
    let release: (p: AccountProfile) => void = () => undefined;
    const t = setup({ getProfile: jest.fn(() => new Promise<AccountProfile>((resolve) => (release = resolve))) });
    const pending = t.controller.mount();
    await flush();
    t.controller.dispose();
    const count = t.states.length;
    release(profile('Y'));
    await pending;
    await t.fire();
    expect(t.states.length).toBe(count);
  });
});
