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

/** How this visit arrived (it-8 D9): decides where a signed-out person is sent. */
export interface EntryContext {
  platform: 'web' | 'native';
  /** Native only: the onboarding slides were shown (or skipped) before. */
  hasSeenOnboarding: boolean;
  /** Signed in earlier in this app session: after a sign-out, go to Log in, not the landing page. */
  hasBeenSignedIn: boolean;
}

/** Signed out: the landing page on a first web visit, the slides on a first native launch. */
export function signedOutHome(entry: EntryContext): Href {
  if (entry.hasBeenSignedIn) return '/sign-in';
  if (entry.platform === 'web') return '/home';
  return entry.hasSeenOnboarding ? '/sign-in' : '/onboarding';
}

/**
 * Which route groups the root stack allows (it-3 D11, it-7 D6). Pure, so it is tested. Fails
 * closed: no profile means neither the tabs nor the admin screens, and `isAdmin` must be true.
 * The session controller sets status and profile in one update, so neither group flashes.
 */
export function routeAccess(
  state: Pick<AuthState, 'status' | 'needsWelcome' | 'profile'>,
  entry: EntryContext,
): RouteAccess {
  const isSignedIn = state.status === 'signedIn';
  const isAdmin = state.profile?.isAdmin === true;
  const hasProfile = state.profile !== null;
  const home = signedOutHome(entry);
  return {
    tabs: isSignedIn && !state.needsWelcome && hasProfile && !isAdmin,
    admin: isSignedIn && hasProfile && isAdmin,
    welcome: isSignedIn && state.needsWelcome && !isAdmin,
    auth: state.status === 'signedOut',
    tabsRedirect: !isSignedIn ? home : isAdmin ? '/admin' : '/welcome',
    adminRedirect: isSignedIn ? '/' : home,
    welcomeRedirect: !isSignedIn ? home : isAdmin ? '/admin' : '/',
    authRedirect: isAdmin ? '/admin' : state.needsWelcome ? '/welcome' : '/',
  };
}
