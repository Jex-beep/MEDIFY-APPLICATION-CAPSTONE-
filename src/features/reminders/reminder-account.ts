import type { TapAuth } from '@/domain/reminder-tap';
import type { AuthState } from '@/features/auth/use-auth';

export type ReminderBinding = { kind: 'keep' } | { kind: 'clear' } | { kind: 'bind'; ownerId: string };

/**
 * What the session means for this phone's reminders (it-10 D5). Only an active, ordinary
 * account is reminded. Signed out, deactivated, deletion requested or an administrator: nothing
 * may stay scheduled. While the session is loading, or the account could not be loaded (an
 * offline start), what is scheduled is kept: a failed read is never treated as a sign-out.
 */
export function reminderBinding(auth: Pick<AuthState, 'status' | 'profile'>): ReminderBinding {
  if (auth.status === 'signedOut') return { kind: 'clear' };
  if (auth.status !== 'signedIn' || !auth.profile) return { kind: 'keep' };
  const { profile } = auth;
  if (profile.isAdmin || profile.state !== 'active') return { kind: 'clear' };
  return { kind: 'bind', ownerId: profile.id };
}

/** The session as the notification-tap guard needs it. */
export function tapAuthFrom(auth: Pick<AuthState, 'status' | 'profile' | 'needsWelcome'>): TapAuth {
  return {
    status: auth.status,
    profileId: auth.profile?.id ?? null,
    isAdmin: auth.profile?.isAdmin === true,
    needsWelcome: auth.needsWelcome,
  };
}
