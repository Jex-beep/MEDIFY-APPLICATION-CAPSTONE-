import type { AttentionItem } from '@/data/offline/offline-types';
import type { DoseView, PendingSync, PeriodOfDay } from '@/data/types';
import { formatTime } from '@/lib/format';

/**
 * Words for offline mode on the phone (it-11). The person must always be able to tell
 * "waiting to sync" (only on this phone) from "saved" (reached Medify). Nothing here claims a
 * dose was saved before the server said so.
 */

const WINDOWS: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
};

/** "Metformin 500 mg, 8:00 am" (or "…, morning"): kept with a queued action (D7). */
export function queueLabel(dose: DoseView): string {
  const { timing } = dose.schedule;
  const when = timing.kind === 'window' ? WINDOWS[timing.window] : formatTime(dose.scheduledAt);
  return `${dose.medication.name} ${dose.medication.dosage}, ${when}`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export const OFFLINE_COPY = {
  offlineTitle: 'You are offline',
  noSavedList: 'We could not reach Medify, and there is no saved list for today on this phone.',
  waitingChip: 'Waiting to sync',
  dialogOfflineNote:
    'You are offline. This will be saved on this phone and sent to Medify when you are back online.',
  asNeededOffline: 'Recording an as-needed dose needs a connection. Try again when you are back online.',
  tryAgain: 'Try again',
  tryAgainLabel: 'Try again to send the waiting confirmations to Medify',
  dismiss: 'Dismiss',
  queueFull:
    'Too many confirmations are waiting on this phone. Connect to the internet so they can be sent, then try again.',
  alreadyQueued:
    'This dose is already saved on this phone and waiting to be sent to Medify. You do not need to do it again.',
  syncPending:
    'This confirmation is still being sent to Medify. Wait until it is saved, then use Undo.',
  savedOnPhone:
    'Saved on this phone. It will be sent to Medify when you are back online, so you do not need to do it again.',
  signOutWarningTitle: 'Some confirmations have not reached Medify yet',
  stayButton: 'Stay signed in',
  signOutAnyway: 'Sign out anyway',
  signOutChecking: 'Checking for confirmations that have not reached Medify…',
} as const;

/** "Showing the list saved at 8:02 am." */
export function savedAtLine(savedAt: Date | null): string {
  return savedAt ? `Showing the list saved at ${formatTime(savedAt)}.` : OFFLINE_COPY.noSavedList;
}

/** "2 confirmations are waiting to be sent to Medify." */
export function waitingLine(count: number): string {
  return `${count} ${plural(count, 'confirmation is', 'confirmations are')} waiting to be sent to Medify.`;
}

/** On a waiting dose card. */
export function pendingLine(pending: PendingSync): string {
  const what = pending.action === 'confirm' ? 'Taken' : 'Skipped';
  return `${what} at ${formatTime(pending.at)}, saved on this phone. It will be sent to Medify when you are back online.`;
}

/** Announced after a queued confirm or skip. */
export function queuedAnnouncement(dose: DoseView, pending: PendingSync): string {
  const what = pending.action === 'confirm' ? 'logged as taken' : 'recorded as skipped';
  return `${dose.medication.name} ${dose.medication.dosage} ${what} on this phone. It will be sent to Medify when you are back online.`;
}

export function signOutWarningBody(count: number): string {
  return (
    `${waitingLine(count)} If you sign out now they stay on this phone and are sent the next time ` +
    'you sign in to this account here. Medify does not know about them until then, so a companion may be told a dose was not confirmed.'
  );
}

const REASONS: Readonly<Record<string, string>> = {
  MDG01: 'This medicine was already logged around that time, so a second entry was not added.',
  MDO01: 'This dose is no longer on your list.',
  MDO02: 'This medicine was stopped before the time you tapped.',
  MDS01: 'This dose was already recorded in another way on another device.',
  MDN01: 'The dose was not open yet at the time you tapped.',
  MDL01: 'It was too late to record this dose by the time you tapped.',
  MDT01: 'It was tapped too long ago, or the phone’s clock changed, so Medify could not use the time.',
  MDT02: 'The dose was changed on another device after you tapped on this phone.',
};

const actionWord = (item: AttentionItem) => (item.action === 'confirm' ? 'confirmation' : 'skip');

/** The spoken label of a notice's "Dismiss" button. */
export function dismissLabel(item: AttentionItem): string {
  return `Dismiss the notice about ${item.label}`;
}

export function attentionTitle(item: AttentionItem): string {
  return item.kind === 'alreadyRecorded'
    ? `${item.label}: already logged`
    : `${item.label}: your ${actionWord(item)} was not saved`;
}

export function attentionBody(item: AttentionItem): string {
  const tapped = `You tapped at ${formatTime(new Date(item.actedAt))} on this phone.`;
  if (item.kind === 'alreadyRecorded') {
    const when = item.detail ? ` at ${formatTime(new Date(item.detail))}` : '';
    return `${tapped} This dose was already logged${when} on another device, so it is recorded once. You do not need to do anything.`;
  }
  const reason = REASONS[item.code] ?? 'Medify could not save it.';
  return `${tapped} ${reason} Check this dose on Today.`;
}
