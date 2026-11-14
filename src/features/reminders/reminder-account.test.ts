import type { AccountProfile, AccountState } from '@/data/auth/auth-repository';
import { OWNER } from '@/domain/reminder-test-helpers';

import { reminderBinding, tapAuthFrom } from './reminder-account';

function profile(over: Partial<AccountProfile> = {}): AccountProfile {
  return {
    id: OWNER,
    displayName: 'Rosa',
    phone: '+639170000001',
    state: 'active',
    deletionDueAt: null,
    email: null,
    isAdmin: false,
    timezone: 'Asia/Manila',
    ...over,
  };
}

describe('reminderBinding (it-10 D5)', () => {
  it('binds an active, signed-in account', () => {
    expect(reminderBinding({ status: 'signedIn', profile: profile() })).toEqual({ kind: 'bind', ownerId: OWNER });
  });

  it('clears when signed out', () => {
    expect(reminderBinding({ status: 'signedOut', profile: null })).toEqual({ kind: 'clear' });
  });

  it.each<AccountState>(['deactivated', 'deletionRequested', 'adminDeactivated'])(
    'clears for an account that is %s',
    (state) => {
      expect(reminderBinding({ status: 'signedIn', profile: profile({ state }) })).toEqual({ kind: 'clear' });
    },
  );

  it('clears for an administrator', () => {
    expect(reminderBinding({ status: 'signedIn', profile: profile({ isAdmin: true }) })).toEqual({ kind: 'clear' });
  });

  it('keeps what is scheduled while the session is loading or the account cannot be loaded', () => {
    expect(reminderBinding({ status: 'loading', profile: null })).toEqual({ kind: 'keep' });
    expect(reminderBinding({ status: 'unavailable', profile: null })).toEqual({ kind: 'keep' });
    expect(reminderBinding({ status: 'signedIn', profile: null })).toEqual({ kind: 'keep' });
  });
});

describe('tapAuthFrom', () => {
  it('describes the session for the tap guard', () => {
    expect(tapAuthFrom({ status: 'signedIn', profile: profile(), needsWelcome: false })).toEqual({
      status: 'signedIn',
      profileId: OWNER,
      isAdmin: false,
      needsWelcome: false,
    });
    expect(tapAuthFrom({ status: 'loading', profile: null, needsWelcome: true })).toEqual({
      status: 'loading',
      profileId: null,
      isAdmin: false,
      needsWelcome: true,
    });
  });
});
