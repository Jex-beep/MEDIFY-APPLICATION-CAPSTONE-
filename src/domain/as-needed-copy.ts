import { daysBetween, formatDayMonth } from '@/lib/dates';
import { formatTime, keepUnitTogether } from '@/lib/format';

import { minutesAgo } from './as-needed';

/**
 * As-needed wording (it-9 D7). Pure, so the card, the dialog, the hook and the error mapper
 * agree. Medify records what the person tells it and never gives dosing advice: nothing here
 * says whether another dose is a good idea.
 */
export const AS_NEEDED_COPY = {
  heading: 'As needed',
  intro: 'These have no set times, so your companion is never alerted about them.',
  statusLabel: 'As needed',
  record: 'Record a dose',
  recordHint: 'You can record another whenever you need one.',
  undo: 'Undo',
  confirm: 'Record dose',
  confirmAnother: 'Record another dose',
  cancel: 'Cancel',
  noScheduled: 'No doses scheduled for today.',
  refreshFailed: 'We could not refresh your as-needed medicines. Check your connection.',
  loadFailed: 'We could not load your as-needed medicines. Check your connection and try again.',
  notFound: 'We could not find this medicine. Please refresh and try again.',
  undoExpired: 'Undo is no longer available for this dose. It stays recorded.',
  /** When the record could not be read back, so "it stays recorded" cannot be claimed. */
  undoUnavailable: 'Undo is no longer available for this dose.',
  /** The answer may be lost after the write: never claim nothing was recorded. */
  networkRecord:
    'We could not reach Medify, so we cannot tell whether this was recorded. Check your connection and try again. Trying again will not record it twice.',
  networkUndo:
    'We could not reach Medify, so we cannot tell whether this was undone. Check your connection, then look at this medicine again before trying.',
  recordedNotRefreshed:
    'This was recorded, but we could not refresh Today yet. It will update in a moment, so you do not need to do it again.',
} as const;

/** "Last recorded today at 2:05 pm." and its yesterday, dated and empty forms. */
export function lastRecordedLine(lastTakenAt: Date | null, now: Date): string {
  if (!lastTakenAt) return 'Nothing recorded yet.';
  const time = formatTime(lastTakenAt);
  const days = daysBetween(lastTakenAt, now);
  if (days <= 0) return `Last recorded today at ${time}.`;
  if (days === 1) return `Last recorded yesterday at ${time}.`;
  return `Last recorded on ${formatDayMonth(lastTakenAt)} at ${time}.`;
}

/** "Recorded 2 times today." from the second intake of the day; otherwise nothing. */
export function countLine(todayCount: number): string | null {
  return todayCount >= 2 ? `Recorded ${todayCount} times today.` : null;
}

export function undoAvailableLine(undoUntil: Date): string {
  return `Available until ${formatTime(undoUntil)}.`;
}

export function dialogTitle(name: string): string {
  return `Record a dose of ${name}?`;
}

export function dialogBody(name: string, dosage: string): string {
  return `${name} ${keepUnitTogether(dosage)}. Medify will record that you took it now.`;
}

function agoText(minutes: number): string {
  if (minutes < 1) return 'less than a minute ago';
  return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
}

/**
 * The "recorded recently" notice: the last time, and how long ago. It states a fact and asks;
 * it never advises. `lastTakenAt` is null when the server's time could not be read.
 */
export function recentNotice(name: string, lastTakenAt: Date | null, now: Date): string {
  const when = lastTakenAt
    ? `at ${formatTime(lastTakenAt)}, ${agoText(minutesAgo(lastTakenAt, now))}`
    : 'a short while ago';
  return `You recorded ${name} ${when}. Record another dose only if you took another one.`;
}

export function notAsNeededText(name: string): string {
  return `${name} now has set times, so its doses are on your schedule. Nothing was recorded.`;
}

export function recordedAnnouncement(name: string, dosage: string, takenAt: Date): string {
  return `${name} ${dosage} recorded at ${formatTime(takenAt)}.`;
}

export function withdrawnAnnouncement(name: string, dosage: string, takenAt: Date): string {
  return `${name} ${dosage} at ${formatTime(takenAt)} is no longer recorded.`;
}
