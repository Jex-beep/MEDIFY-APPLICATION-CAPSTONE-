import type { DayKey } from '@/data/types';
import { addDays, formatShortDate, fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';
import { formatTime } from '@/lib/format';

import type { DayRange } from './record-range';

/** Administrator screen formatting (it-7 D6; 166, 167). Pure: DayKey strings in and out. */

export type AdminAccountState = 'active' | 'deactivated' | 'adminDeactivated' | 'deletionRequested';
export type AdminActionKind = 'deactivate' | 'reactivate';
export type StateTone = 'success' | 'neutral' | 'alert';

/** [SIGN-OFF] C51: the two deactivations are told apart in words, never by colour alone. */
export const STATE_LABELS: Readonly<Record<AdminAccountState, { label: string; tone: StateTone }>> = {
  active: { label: 'Active', tone: 'success' },
  deactivated: { label: 'Deactivated by the user', tone: 'neutral' },
  adminDeactivated: { label: 'Deactivated by an administrator', tone: 'neutral' },
  deletionRequested: { label: 'Deletion requested', tone: 'alert' },
};

export const ADMIN_COPY = {
  accountsTitle: 'Accounts',
  privacyInfo:
    'You manage accounts only. Medicines, schedules, doses, supply and adherence records are not visible to administrators.',
  searchLabel: 'Search by name',
  noAction: 'No action available',
  auditTitle: 'Audit log',
  auditSubtitle:
    'Every administrator action is recorded here with the action, the account affected, the time and the administrator who performed it.',
  auditEmpty: 'No administrator actions in this period.',
  accountsEmpty: 'No accounts match these filters.',
  stateChanged: "This account's status changed. The list has been refreshed.",
  deletedAccount: 'Deleted account',
  formerAdmin: 'Former administrator',
} as const;

export function stateLabel(state: AdminAccountState): string {
  return STATE_LABELS[state].label;
}

/** "Deleted on 15 Nov 2026" under the chip of a deletion request. */
export function deletionSubLine(dueOn: DayKey | null): string | null {
  return dueOn && isValidDayKey(dueOn) ? `Deleted on ${formatShortDate(fromDayKey(dueOn))}` : null;
}

/** "14 Aug 2026" */
export function formatDayKey(day: DayKey): string {
  return isValidDayKey(day) ? formatShortDate(fromDayKey(day)) : day;
}

export function actionLabel(action: AdminActionKind): string {
  return action === 'deactivate' ? 'Deactivated account' : 'Reactivated account';
}

/** Which action an administrator can take on a state (C51); null means none. */
export function actionFor(state: AdminAccountState): AdminActionKind | null {
  if (state === 'active' || state === 'deactivated') return 'deactivate';
  return state === 'adminDeactivated' ? 'reactivate' : null;
}

/** A purged account has no name left: it shows as "Deleted account" (NFR-21). */
export function displayAccountName(name: string | null): string {
  return name ?? ADMIN_COPY.deletedAccount;
}

export function displayAdminName(name: string | null): string {
  return name ?? ADMIN_COPY.formerAdmin;
}

// ---- Registered presets (166) ----

export type RegisteredPreset = 'any' | 'last7' | 'last30' | 'last12Months';

export const REGISTERED_PRESETS: readonly { value: RegisteredPreset; label: string }[] = [
  { value: 'any', label: 'Any date' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'last12Months', label: 'Last 12 months' },
];

/** The first registration day included, or null for any date. Today counts as one of the days. */
export function registeredFromPreset(preset: RegisteredPreset, today: DayKey): DayKey | null {
  const day = fromDayKey(today);
  switch (preset) {
    case 'last7':
      return toDayKey(addDays(day, -6));
    case 'last30':
      return toDayKey(addDays(day, -29));
    case 'last12Months':
      return toDayKey(new Date(day.getFullYear() - 1, day.getMonth(), day.getDate() + 1));
    default:
      return null;
  }
}

// ---- Audit date presets (167) ----

export type AuditPreset = 'thisMonth' | 'lastMonth' | 'last3Months' | 'last12Months';

export const AUDIT_PRESETS: readonly { value: AuditPreset; label: string }[] = [
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'last3Months', label: 'Last 3 months' },
  { value: 'last12Months', label: 'Last 12 months' },
];

/** An inclusive range of the admin's days, never longer than 366 days (the server's limit). */
export function auditRangePreset(preset: AuditPreset, today: DayKey): DayRange {
  const d = fromDayKey(today);
  const y = d.getFullYear();
  const m = d.getMonth();
  switch (preset) {
    case 'lastMonth':
      return { from: toDayKey(new Date(y, m - 1, 1)), to: toDayKey(new Date(y, m, 0)) };
    case 'last3Months':
      return { from: toDayKey(new Date(y, m - 3, d.getDate() + 1)), to: today };
    case 'last12Months':
      return { from: toDayKey(new Date(y - 1, m, d.getDate() + 1)), to: today };
    default:
      return { from: toDayKey(new Date(y, m, 1)), to: today };
  }
}

const LOCAL_STAMP = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

/** "2026-10-11T09:42" (the admin's local time from the server) -> "11 Oct 2026, 9:42 am". */
export function formatAuditTime(atLocal: string): string {
  const match = LOCAL_STAMP.exec(atLocal);
  if (!match) return atLocal;
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  return `${formatShortDate(date)}, ${formatTime(date)}`;
}

export function isAuditStamp(value: unknown): value is string {
  return typeof value === 'string' && LOCAL_STAMP.test(value) && isValidDayKey(value.slice(0, 10));
}
