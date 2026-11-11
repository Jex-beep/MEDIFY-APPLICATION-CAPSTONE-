import type { AccountProfile } from '@/data/auth/auth-repository';

import { routeAccess } from './route-guards';

const profile = (isAdmin: boolean): AccountProfile => ({
  id: 'u1',
  displayName: 'Jo',
  phone: null,
  state: 'active',
  deletionDueAt: null,
  email: null,
  isAdmin,
});

describe('routeAccess (it-7 D6)', () => {
  it('an administrator can reach only /admin; the tabs send them there', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: profile(true) });
    expect(access).toMatchObject({ tabs: false, admin: true, welcome: false, auth: false });
    expect(access.tabsRedirect).toBe('/admin');
    expect(access.authRedirect).toBe('/admin');
  });

  it('anyone else is kept out of /admin and sent to Today', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: profile(false) });
    expect(access).toMatchObject({ tabs: true, admin: false });
    expect(access.adminRedirect).toBe('/');
  });

  it('fails closed without a profile', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: false, profile: null });
    expect(access.tabs).toBe(false);
    expect(access.admin).toBe(false);
  });

  it('signed out: only the sign-in screens, and both groups go to Log in', () => {
    const access = routeAccess({ status: 'signedOut', needsWelcome: false, profile: null });
    expect(access).toMatchObject({ tabs: false, admin: false, welcome: false, auth: true });
    expect(access.tabsRedirect).toBe('/sign-in');
    expect(access.adminRedirect).toBe('/sign-in');
  });

  it('a new account goes to the welcome screen first', () => {
    const access = routeAccess({ status: 'signedIn', needsWelcome: true, profile: profile(false) });
    expect(access).toMatchObject({ tabs: false, welcome: true });
    expect(access.tabsRedirect).toBe('/welcome');
    expect(access.welcomeRedirect).toBe('/');
  });
});
