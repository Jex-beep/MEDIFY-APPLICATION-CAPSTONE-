import type { AccountProfile } from '@/data/auth/auth-repository';

import { routeAccess, signedOutHome, type EntryContext } from './route-guards';

const profile = (isAdmin: boolean): AccountProfile => ({
  id: 'u1',
  displayName: 'Jo',
  phone: null,
  state: 'active',
  deletionDueAt: null,
  email: null,
  isAdmin,
  timezone: 'Asia/Manila',
});

const RETURNING: EntryContext = { platform: 'native', hasSeenOnboarding: true, hasBeenSignedIn: true };

describe('routeAccess (it-7 D6)', () => {
  it('an administrator can reach only /admin; the tabs send them there', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: profile(true) }, RETURNING);
    expect(access).toMatchObject({ tabs: false, admin: true, welcome: false, auth: false });
    expect(access.tabsRedirect).toBe('/admin');
    expect(access.authRedirect).toBe('/admin');
  });

  it('anyone else is kept out of /admin and sent to Today', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: profile(false) }, RETURNING);
    expect(access).toMatchObject({ tabs: true, admin: false });
    expect(access.adminRedirect).toBe('/');
    expect(access.authRedirect).toBe('/');
  });

  it('fails closed without a profile', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: null }, RETURNING);
    expect(access.tabs).toBe(false);
    expect(access.admin).toBe(false);
  });

  it('signed out: only the sign-in screens, and both groups go to Log in', () => {
    const access = routeAccess({ status: 'signedOut', needsWelcome: false, profile: null }, RETURNING);
    expect(access).toMatchObject({ tabs: false, admin: false, welcome: false, auth: true });
    expect(access.tabsRedirect).toBe('/sign-in');
    expect(access.adminRedirect).toBe('/sign-in');
    expect(access.welcomeRedirect).toBe('/sign-in');
  });

  it('a new account goes to the welcome screen first', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: true, profile: profile(false) }, RETURNING);
    expect(access).toMatchObject({ tabs: false, welcome: true });
    expect(access.tabsRedirect).toBe('/welcome');
    expect(access.welcomeRedirect).toBe('/');
  });
});

describe('where a signed-out visit starts (it-8 D9)', () => {
  const signedOut = { status: 'signedOut' as const, needsWelcome: false, profile: null };
  const table: [EntryContext, string][] = [
    [{ platform: 'web', hasSeenOnboarding: false, hasBeenSignedIn: false }, '/home'],
    [{ platform: 'web', hasSeenOnboarding: true, hasBeenSignedIn: false }, '/home'],
    [{ platform: 'web', hasSeenOnboarding: false, hasBeenSignedIn: true }, '/sign-in'],
    [{ platform: 'native', hasSeenOnboarding: false, hasBeenSignedIn: false }, '/onboarding'],
    [{ platform: 'native', hasSeenOnboarding: true, hasBeenSignedIn: false }, '/sign-in'],
    [{ platform: 'native', hasSeenOnboarding: false, hasBeenSignedIn: true }, '/sign-in'],
  ];

  it.each(table)('%j goes to %s', (entry, expected) => {
    expect(signedOutHome(entry)).toBe(expected);
    const access = routeAccess(signedOut, entry);
    expect(access.tabsRedirect).toBe(expected);
    expect(access.adminRedirect).toBe(expected);
    expect(access.welcomeRedirect).toBe(expected);
  });

  it.each(table)('signed in, %j still opens on Today (NFR-03)', (entry) => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: profile(false) }, entry);
    expect(access.tabs).toBe(true);
    expect(access.auth).toBe(false);
    expect(access.authRedirect).toBe('/');
  });
});
