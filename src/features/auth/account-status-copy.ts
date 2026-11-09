import type { AccountProfile } from '@/data/auth/auth-repository';
import { formatShortDate } from '@/lib/dates';

/** Copy for a suspended account (145 / 169, plan D13). Null while the account is active. */
export interface StatusCopy {
  kind: 'deactivated' | 'deletionRequested';
  title: string;
  body: string;
  banner: string;
  action: string;
}

export function statusCopy(profile: AccountProfile | null): StatusCopy | null {
  if (profile?.state === 'deactivated') {
    return {
      kind: 'deactivated',
      title: 'Reactivate your account?',
      body: "Your account is deactivated. Reactivate it to start your reminders and your companion's alerts again.",
      banner: "Your account is deactivated, so reminders and your companion's alerts are off.",
      action: 'Reactivate account',
    };
  }
  if (profile?.state === 'deletionRequested') {
    const date = profile.deletionDueAt ? formatShortDate(profile.deletionDueAt) : 'a date soon';
    return {
      kind: 'deletionRequested',
      title: 'Cancel account deletion?',
      body: `Your account is set to be deleted on ${date}. Cancel the deletion to keep your account and restore your reminders and alerts.`,
      banner: `Your account is set to be deleted on ${date}, so reminders and your companion's alerts are off.`,
      action: 'Cancel deletion',
    };
  }
  return null;
}
