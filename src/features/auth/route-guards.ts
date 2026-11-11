import type { Href } from 'expo-router';

import type { AuthState } from './use-auth';

export interface RouteAccess {
  /** The app's tabs (Today, Medicines, ...). Never for an administrator (it-7 D6). */
  tabs: boolean;
  /** The administrator screens. Only for an administrator whose profile has loaded. */
  admin: boolean;
  welcome: boolean;
  auth: boolean;
  /** Where a refused group sends the person. */
  tabsRedirect: Href;
  adminRedirect: Href;
  welcomeRedirect: Href;
  authRedirect: Href;
}

/**
 * Which route groups the root stack allows (it-3 D11, it-7 D6). Pure, so it is tested. Fails
 * closed: no profile means neither the tabs nor the admin screens, and `isAdmin` must be true.
 * The session controller sets status and profile in one update, so neither group flashes.
 */
export function routeAccess(state: Pick<AuthState, 'status' | 'needsWelcome' | 'profile'>): RouteAccess {
  const isSignedIn = state.status === 'signedIn';
  const isAdmin = state.profile?.isAdmin === true;
  const hasProfile = state.profile !== null;
  return {
    tabs: isSignedIn && !state.needsWelcome && hasProfile && !isAdmin,
    admin: isSignedIn && hasProfile && isAdmin,
    welcome: isSignedIn && state.needsWelcome && !isAdmin,
    auth: state.status === 'signedOut',
    tabsRedirect: !isSignedIn ? '/sign-in' : isAdmin ? '/admin' : '/welcome',
    adminRedirect: isSignedIn ? '/' : '/sign-in',
    welcomeRedirect: !isSignedIn ? '/sign-in' : isAdmin ? '/admin' : '/',
    authRedirect: isAdmin ? '/admin' : state.needsWelcome ? '/welcome' : '/',
  };
}
