import type { AccountProfile } from '@/data/auth/auth-repository';
import { keepUntilText } from '@/domain/account-copy';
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
    // The purge date (it-16 D9): the day the 30-day warning gives, or before any warning the
    // earliest it could give. Without it, the dateless wording.
    const date = keepUntilText(profile.keepUntil);
    return {
      kind: 'deactivated',
      title: 'Reactivate your account?',
      body: date
        ? `Your account is deactivated. If it stays deactivated, it and all its records will be permanently deleted after ${date}. Reactivate it to keep it and to start your reminders and any companion alerts again.`
        : 'Your account is deactivated. Reactivate it to start your reminders and any companion alerts again.',
      banner: date
        ? `Your account is deactivated, so reminders and companion alerts are off. It will be permanently deleted after ${date} unless you reactivate it.`
        : 'Your account is deactivated, so reminders and companion alerts are off.',
      action: 'Reactivate account',
    };
  }
  if (profile?.state === 'deletionRequested') {
    const date = profile.deletionDueAt ? formatShortDate(profile.deletionDueAt) : 'a date soon';
    return {
      kind: 'deletionRequested',
      title: 'Cancel account deletion?',
      body: `Your account is set to be deleted on ${date}. Cancel the deletion to keep your account and restore your reminders and alerts.`,
      banner: `Your account is set to be deleted on ${date}, so reminders and companion alerts are off.`,
      action: 'Cancel deletion',
    };
  }
  return null;
}
