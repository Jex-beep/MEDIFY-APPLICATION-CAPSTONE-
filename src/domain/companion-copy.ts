import type { CompanionDose, Notice, Pairing, SuspensionReason } from '@/data/companion-types';
import type { DoseTiming, PeriodOfDay } from '@/data/types';
import { formatTime } from '@/lib/format';

/**
 * Companion copy (plan D14). Plain functions, so every string is tested. No gendered
 * pronouns anywhere: people are named ("Rosa's medicines"). The dose strings match the
 * server's push text (server/src/alertCopy.js).
 */

export interface NoticeText {
  title: string;
  /** Null for one-sentence notices. */
  body: string | null;
}

const WINDOW_TIME: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'this morning',
  afternoon: 'this afternoon',
  evening: 'this evening',
};

function dueText(scheduledAt: Date, timing: DoseTiming): string {
  return timing.kind === 'window' ? WINDOW_TIME[timing.window] : formatTime(scheduledAt);
}

const SUSPENDED: Readonly<Record<SuspensionReason, (p: string) => string>> = {
  deactivated: (p) =>
    `${p} has deactivated their account, so you won't get alerts for ${p}'s doses. If ${p} signs in again, alerts resume.`,
  deletionRequested: (p) =>
    `${p} has asked to delete their account, so you won't get alerts for ${p}'s doses.`,
  adminDeactivated: (p) => `${p}'s account isn't active, so you won't get alerts for ${p}'s doses.`,
};

export const UNREADABLE_NOTICE = "Medify couldn't show this alert. Update the app, or check Companions.";

/** Title and body for a notice card, banner or announcement. */
export function noticeText(notice: Notice): NoticeText {
  switch (notice.kind) {
    case 'doseNotConfirmed': {
      const p = notice.primaryName;
      const med = notice.medicationName;
      const what = `${med} ${notice.dosage}, due ${dueText(notice.scheduledAt, notice.timing)}`;
      const checkIn = `You may want to check in with ${p}.`;
      const title = notice.isUnverified ? `Medify couldn't verify ${p}'s ${med}` : `${p} hasn't confirmed ${med}`;
      const body = notice.isUnverified
        ? `${what}, could not be verified. ${p}'s phone hasn't synced, so it may have been taken. ${checkIn}`
        : `${what}, wasn't confirmed in time. ${checkIn}`;
      return { title: notice.stage === 2 ? `Still not confirmed: ${title}` : title, body };
    }
    case 'doseConfirmedLate': {
      const when =
        notice.timing.kind === 'window' ? notice.timing.window : formatTime(notice.scheduledAt);
      return {
        title: `${notice.primaryName} has now confirmed the dose`,
        body: notice.receivedOfflineAt
          ? `The ${when} ${notice.medicationName} dose you were told about was confirmed at ${formatTime(notice.confirmedAt)} on ${notice.primaryName}'s phone. The phone was offline, so this reached Medify at ${formatTime(notice.receivedOfflineAt)}.`
          : `The ${when} ${notice.medicationName} dose you were told about was confirmed at ${formatTime(notice.confirmedAt)}.`,
      };
    }
    case 'primarySuspended':
      return { title: SUSPENDED[notice.reason](notice.primaryName), body: null };
    case 'primaryResumed': {
      const p = notice.primaryName;
      return { title: `${p}'s account is active again, so alerts for ${p}'s doses are back on.`, body: null };
    }
    case 'companionSuspended':
      return {
        title: `${notice.companionName}'s account isn't active, so no one is told when you don't confirm a dose.`,
        body: null,
      };
    case 'companionResumed': {
      const c = notice.companionName;
      return { title: `${c}'s account is active again, so ${c} is told when you don't confirm a dose.`, body: null };
    }
    case 'companionLeft':
      return {
        title: `${notice.companionName} stopped being your companion, so no one is told when you don't confirm a dose. You can ask someone else on Companions.`,
        body: null,
      };
    case 'primaryDeleted':
      return {
        title: `${notice.primaryName}'s account has been deleted, so you will no longer get alerts for their doses.`,
        body: null,
      };
    case 'companionDeleted':
      return {
        title: `${notice.companionName}'s account has been deleted, so they are no longer your companion. You can ask someone else on Companions.`,
        body: null,
      };
    case 'unreadable':
      return { title: UNREADABLE_NOTICE, body: null };
  }
}

/** The person a dose notice is about, for its "View {P}'s medicines" action. */
export function noticePrimaryName(notice: Notice): string | null {
  return notice.kind === 'doseNotConfirmed' || notice.kind === 'doseConfirmedLate'
    ? notice.primaryName
    : null;
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Today, 8:15 pm" or "Mon 9 Nov, 8:15 pm". */
export function noticeTimeLabel(at: Date, now: Date): string {
  const day = isSameDay(at, now)
    ? 'Today'
    : `${SHORT_WEEKDAYS[at.getDay()]} ${at.getDate()} ${SHORT_MONTHS[at.getMonth()]}`;
  return `${day}, ${formatTime(at)}`;
}

export type StatusTone = 'taken' | 'late' | 'alert' | 'info' | 'neutral';

/** "Active" / "Paused" (own companion) / "Alerts paused" (people you look out for) / "Account not active". */
export function pairingStatusLabel(pairing: Pairing): { label: string; tone: StatusTone } {
  if (!pairing.isCounterpartActive) return { label: 'Account not active', tone: 'alert' };
  if (pairing.status === 'paused') {
    return { label: pairing.role === 'companion' ? 'Alerts paused' : 'Paused', tone: 'late' };
  }
  return { label: 'Active', tone: 'taken' };
}

/** The chip on a companion's view of one dose (164 / 182). */
export function companionDoseChip(dose: CompanionDose): { label: string; tone: StatusTone } {
  const at = dose.at ? formatTime(dose.at) : null;
  switch (dose.state) {
    case 'taken':
      return { label: at ? `Taken ${at}` : 'Taken', tone: 'taken' };
    case 'takenLate':
      return { label: at ? `Taken late ${at}` : 'Taken late', tone: 'late' };
    case 'skipped':
      return { label: 'Skipped', tone: 'neutral' };
    case 'notConfirmed':
      return { label: 'Not confirmed', tone: 'alert' };
    case 'notYetOpen':
      return { label: at ? `Opens ${at}` : 'Not open yet', tone: 'info' };
    case 'due':
      return { label: 'Due now', tone: 'neutral' };
  }
}

export function inviteSuccess(maskedPhone: string): string {
  return `Request sent to ${maskedPhone}.`;
}

export type PairingAction = 'pause' | 'end' | 'cancelRequest' | 'decline' | 'leave';

export interface DialogCopy {
  title: string;
  body: string;
  keepLabel: string;
  confirmLabel: string;
  isDestructive: boolean;
}

/** Confirmation dialogs (D14). `name` is a person's name, or a masked number for a request. */
export function pairingDialogCopy(action: PairingAction, name: string): DialogCopy {
  switch (action) {
    case 'pause':
      return {
        title: `Pause alerts to ${name}?`,
        body: `${name} won't be told about doses you don't confirm, and can't see your medicines, until you resume. Doses missed while paused are never sent later.`,
        keepLabel: 'Keep alerts on',
        confirmLabel: 'Pause alerts',
        isDestructive: false,
      };
    case 'end':
      return {
        title: `End ${name} as your companion?`,
        body: `${name} will stop getting alerts and won't be able to see your medicines. To have a companion again, you'll send a new request.`,
        keepLabel: `Keep ${name}`,
        confirmLabel: 'End',
        isDestructive: true,
      };
    case 'cancelRequest':
      return {
        title: `Cancel your request to ${name}?`,
        body: "They won't see it any more.",
        keepLabel: 'Keep request',
        confirmLabel: 'Cancel request',
        isDestructive: true,
      };
    case 'decline':
      return {
        title: `Decline ${name}'s request?`,
        body: `${name} will see that you said no.`,
        keepLabel: 'Go back',
        confirmLabel: 'Decline',
        isDestructive: true,
      };
    case 'leave':
      return {
        title: `Stop looking out for ${name}?`,
        body: `You'll stop getting alerts about ${name}'s doses and won't be able to see ${name}'s medicines. ${name} will be told you stepped back.`,
        keepLabel: 'Keep looking out',
        confirmLabel: 'Stop',
        isDestructive: true,
      };
  }
}

/** The sample alert quoted in the consent dialog: Metformin 500 mg at 8:00 pm, verified. */
export function sampleAlert(name: string): Notice {
  const eightPm = new Date(2000, 0, 1, 20, 0);
  return {
    id: 'sample',
    kind: 'doseNotConfirmed',
    createdAt: eightPm,
    readAt: null,
    pairingId: null,
    primaryName: name,
    medicationName: 'Metformin',
    dosage: '500 mg',
    scheduledAt: eightPm,
    timing: { kind: 'fixed', time: '20:00' },
    stage: 1,
    isUnverified: false,
  };
}

/** FR-23: what accepting means, before the invitee agrees. Quotes a real alert's text. */
export function acceptCopy(name: string): { title: string; paragraphs: string[] } {
  const example = noticeText(sampleAlert(name));
  return {
    title: 'Before you accept',
    paragraphs: [
      `Medify will tell you when one of ${name}'s doses isn't confirmed in time. An alert shows ${name}'s name, the medicine, its dose and its time, for example: "${example.title}. ${example.body}"`,
      `You'll be able to see ${name}'s medicines, schedule and dose record, including doses from before you were paired. You can't change anything or record doses for ${name}.`,
      "Alerts appear in Medify and are also sent as a text message to your mobile number. A text message stays in your phone's inbox as plain text, so anyone who can read your messages could see it.",
      `If an alert says Medify couldn't verify a dose, ${name}'s phone hadn't synced, so the dose may have been taken.`,
    ],
  };
}

export function resumedMessage(name: string): string {
  return `Alerts to ${name} are on again.`;
}
