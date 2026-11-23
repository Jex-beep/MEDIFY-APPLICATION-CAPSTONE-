import { formatShortDate } from '@/lib/dates';
import { formatLocalPhone } from '@/lib/phone';

import { formatKeepUntil, keepUntilFrom } from './keep-until';

/**
 * My Account copy (it-7 D5; 164, 165, 166, 183). [SIGN-OFF] C83 / it-12 D9: the "one year"
 * sentence is back now that FR-05a is built; C45: the number hint no longer claims SMS reminders.
 */

/** FR-05: a deletion request runs this many days (mirrors c_deletion_days in the SQL). */
export const DELETION_DAYS = 30;
/** request_my_deletion needs a password sign-in this recent (mirrors c_reauth_window). */
export const REAUTH_WINDOW_MINUTES = 5;

/**
 * FR-05a (it-12 D9; mockups 164, 165): an account its holder deactivated is erased after a year.
 * The server erases it only after an SMS gateway accepted the warning for it.
 */
export const DEACTIVATED_PURGE_SENTENCE =
  'If you stay deactivated for one year, your account and records are permanently deleted. Medify texts you 30 days before that happens.';

export const ACCOUNT_COPY = {
  titleWide: 'Your Account',
  titleMobile: 'Your account',
  detailsTitle: 'Your details',
  nameLabel: 'Your name',
  nameHint: 'This is the name a companion sees in an alert.',
  phoneLabel: 'Mobile number',
  phoneHint: 'You sign in with this number.',
  // Changing the number (it-9 D9): a dialog with the password, the new number, then the code.
  changeNumber: 'Change number',
  changeNumberTitle: 'Change your mobile number',
  changeNumberPasswordLabel: 'Your password',
  newPhoneLabel: 'New mobile number',
  newPhoneHint: 'A Philippine mobile number, like 0917 555 0134.',
  changeNumberNotice:
    'Medify will text a code to the new number to check it is yours. Companion requests sent to your old number will no longer reach you.',
  sendCode: 'Send code',
  checkPhoneTitle: 'Check your new phone',
  sendNewCode: 'Send a new code',
  useDifferentNumber: 'Use a different number',
  confirmNumber: 'Confirm number',
  emailLabel: 'Email address (optional)',
  emailHint: 'Not used for sign-in, reminders or alerts.',
  passwordLabel: 'Change password',
  saved: 'Your details are saved.',
  passwordChanged: 'Your password is changed.',
  serverInvalid: 'Check your name and email address, then save again.',
  deactivateTitle: 'Deactivate your account',
  deactivateBody:
    `Stops your reminders and your companion's alerts. Your records are kept, and you can sign in again and confirm to reactivate. ${DEACTIVATED_PURGE_SENTENCE}`,
  deactivateDialogTitle: 'Deactivate your account?',
  deactivateDialogBody: `Your reminders and your companion's alerts will stop, and your companions won't see your account. Your records are kept. Sign in again and confirm at any time to reactivate. ${DEACTIVATED_PURGE_SENTENCE}`,
  deleteTitle: 'Delete your account',
  deleteBody: `Your account and all its records are deleted ${DELETION_DAYS} days after you ask. Sign in and confirm during that time to cancel. Anyone you are paired with is told.`,
  deletePageTitle: 'Delete your account?',
  deletePageBody: `Your account and every medication, dose, supply and history record in it will be permanently deleted in ${DELETION_DAYS} days. Until then your reminders and your companion's alerts stop. Sign in and confirm within ${DELETION_DAYS} days to cancel.`,
  deletePageWarning: "After that, it can't be undone.",
  deletePasswordLabel: 'Enter your password to continue',
  statusDeactivated: "Your account is deactivated, so reminders and your companion's alerts are off.",
} as const;

/** The notice on Your account after the number changed. */
export function numberChangedText(phone: string): string {
  return `Your mobile number is now ${formatLocalPhone(phone)}. Use it the next time you sign in.`;
}

/** "15 Dec 2026" */
export function formatDueDate(due: Date): string {
  return formatShortDate(due);
}

/** "14 December 2027" for a real purge day (it-16 D9), or null: then the dateless wording stays. */
export function keepUntilText(keepUntil: unknown): string | null {
  const day = keepUntilFrom(keepUntil);
  return day ? formatKeepUntil(day) : null;
}

/** The "Your account is deactivated" card on Your account, with the purge date when known. */
export function deactivatedStatusText(keepUntil: string | null | undefined): string {
  const date = keepUntilText(keepUntil);
  return date
    ? `${ACCOUNT_COPY.statusDeactivated} It will be permanently deleted after ${date} unless you reactivate it.`
    : ACCOUNT_COPY.statusDeactivated;
}

export function deletionStatusText(due: Date | null): string {
  return due
    ? `Your account is set to be deleted on ${formatDueDate(due)}.`
    : 'Your account is set to be deleted soon.';
}

/** Why the person is on the sign-in screen after leaving My Account (held in memory only). */
export type SignedOutNotice =
  | { kind: 'deactivated' }
  | { kind: 'deletionRequested'; dueAt: Date | null };

export function signedOutNoticeCopy(notice: SignedOutNotice): { title: string; body: string } {
  if (notice.kind === 'deactivated') {
    return {
      title: 'Your account is deactivated.',
      body: "Reminders and your companion's alerts are off. Sign in at any time to reactivate it.",
    };
  }
  return {
    title: notice.dueAt
      ? `Your account will be deleted on ${formatDueDate(notice.dueAt)}.`
      : 'Your account will be deleted soon.',
    body: 'Sign in before then to cancel the deletion.',
  };
}
