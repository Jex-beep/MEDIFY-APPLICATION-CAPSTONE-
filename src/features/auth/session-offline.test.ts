import type { AccountProfile, AuthSession } from '@/data/auth/auth-repository';

import { createSessionController, SIGNED_OUT, type SessionDeps } from './session-controller';
import type { AuthState } from './use-auth';

const profile = (id: string, extra: Partial<AccountProfile> = {}): AccountProfile => ({
  id,
  displayName: id,
  phone: '+639170000001',
  state: 'active',
  deletionDueAt: null,
  email: null,
  isAdmin: false,
  timezone: 'Asia/Manila',
  ...extra,
});

function setup(auth: Partial<SessionDeps['auth']>, saved: AccountProfile | null) {
  let state: AuthState = { ...SIGNED_OUT, status: 'loading' };
  const offline = {
    bind: jest.fn(async () => undefined),
    savedAccount: jest.fn(async () => saved),
    saveAccount: jest.fn(async () => undefined),
  };
  const controller = createSessionController({
    auth: {
      getSession: jest.fn(async (): Promise<AuthSession | null> => ({ userId: 'Y' })),
      onSessionChange: jest.fn(() => () => undefined),
      getProfile: jest.fn(async () => profile('Y')),
      signOut: jest.fn(async () => undefined),
      ...auth,
    },
    hub: { start: jest.fn(), stop: jest.fn(), refreshAuth: jest.fn() },
    onSignedOut: jest.fn(),
    retryDelayMs: 0,
    offline,
    setState: (update) => {
      state = update(state);
    },
  });
  return { controller, offline, state: () => state };
}

const unreachable = () => Promise.reject(new Error('network'));

describe('session controller, offline mode (it-11 D8)', () => {
  it('a loaded account is saved for an offline start and its queue is bound', async () => {
    const t = setup({}, null);
    await t.controller.mount();
    expect(t.offline.saveAccount).toHaveBeenCalledWith(profile('Y'));
    expect(t.offline.bind).toHaveBeenCalledWith('Y');
    expect(t.state()).toMatchObject({ status: 'signedIn', isOffline: false });
  });

  it('a profile that cannot load uses the saved account of the same user', async () => {
    const t = setup({ getProfile: jest.fn(unreachable) }, profile('Y'));
    await t.controller.mount();
    expect(t.state()).toMatchObject({ status: 'signedIn', isOffline: true, profile: { id: 'Y' } });
    expect(t.offline.saveAccount).not.toHaveBeenCalled();
    expect(t.offline.bind).toHaveBeenCalledWith('Y');
  });

  it('never uses another account’s saved profile', async () => {
    const t = setup({ getProfile: jest.fn(unreachable) }, profile('X'));
    await t.controller.mount();
    expect(t.state()).toMatchObject({ status: 'unavailable', profile: null });
    expect(t.offline.bind).not.toHaveBeenCalled();
  });

  it('a session that cannot be read (expired token, no network) enters the saved account', async () => {
    const t = setup({ getSession: jest.fn(unreachable) }, profile('Y'));
    await t.controller.mount();
    expect(t.state()).toMatchObject({ status: 'signedIn', isOffline: true, profile: { id: 'Y' } });
    expect(t.offline.bind).toHaveBeenCalledWith('Y');
  });

  it('with nothing saved (or an administrator saved) an unreadable session stays unavailable', async () => {
    const none = setup({ getSession: jest.fn(unreachable) }, null);
    await none.controller.mount();
    expect(none.state().status).toBe('unavailable');
    const admin = setup({ getSession: jest.fn(unreachable) }, profile('Y', { state: 'adminDeactivated' }));
    await admin.controller.mount();
    expect(admin.state().status).toBe('unavailable');
  });

  it('no saved account is ever used after sign-out (null session)', async () => {
    const t = setup({ getSession: jest.fn(async () => null) }, profile('Y'));
    await t.controller.mount();
    expect(t.state().status).toBe('signedOut');
    expect(t.offline.savedAccount).not.toHaveBeenCalled();
  });
});
