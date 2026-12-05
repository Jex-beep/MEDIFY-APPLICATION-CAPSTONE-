import type { DoseCardState, DoseView } from '@/data/types';

import { reminderBody, reminderTitle } from './reminder-copy';
import { reminderDueAt, reminderFireAt, type IsReminded } from './reminder-timing';

export { REMINDER_CATCH_UP_MS, REMINDER_MIN_LEAD_MS, reminderFireAt } from './reminder-timing';

/**
 * Dose reminders on the device (it-10; FR-27, FR-29). Pure rules: which server-generated dose
 * gets a local notification, at which instant, and how the set scheduled on the phone is brought
 * in line with it. Nothing here is computed from wall-clock times: the instant is the server's.
 */

const HOUR_MS = 60 * 60_000;
/** How far ahead reminders are scheduled; topped up whenever the app is opened (D3). */
export const REMINDER_HORIZON_MS = 48 * HOUR_MS;
/** How far back doses are read, so delivered notifications can be cleared (D5). */
export const REMINDER_LOOKBACK_MS = 24 * HOUR_MS;
/** iOS keeps at most 64 pending notifications; stay well under it. */
export const MAX_SCHEDULED_REMINDERS = 48;
export const REMINDER_ID_PREFIX = 'medify-dose-';
export const REMINDER_KIND = 'medify.dueDose';

/** What travels with a notification: ids and times only, never a medicine name. */
export type ReminderData = {
  kind: typeof REMINDER_KIND;
  doseId: string;
  ownerId: string;
  /** Epoch milliseconds. */
  fireAt: number;
  /**
   * Changes when the due time, the text or exact-alarm access changes, so the reminder is
   * replaced. Built on the due instant, not the fire instant, so a catch-up keeps it.
   */
  sig: string;
};

export interface PlannedReminder {
  identifier: string;
  doseId: string;
  /** When the dose is due; `fireAt` is later only for a catch-up (it-19 D3). */
  dueAt: Date;
  fireAt: Date;
  title: string;
  body: string;
  data: ReminderData;
}

/** A Medify reminder found on the phone. Null fields mean its data could not be read. */
export interface ScheduledReminder {
  identifier: string;
  doseId: string | null;
  ownerId: string | null;
  sig: string | null;
}

export interface ReminderPlan {
  cancel: string[];
  schedule: PlannedReminder[];
}

const RESOLVED: ReadonlySet<DoseCardState> = new Set(['confirmed', 'loggedRecently', 'confirmedLate', 'skipped']);

export function reminderId(doseId: string): string {
  return `${REMINDER_ID_PREFIX}${doseId}`;
}

/** A short fingerprint (djb2), so the data never carries the medicine's name. */
function signature(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash * 33) ^ value.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

function planned(dose: DoseView, ownerId: string, dueAt: Date, fireAt: Date, isExact: boolean): PlannedReminder {
  const title = reminderTitle(dose);
  const body = reminderBody(dose);
  const mode = isExact ? 'exact' : 'inexact';
  return {
    identifier: reminderId(dose.id),
    doseId: dose.id,
    dueAt,
    fireAt,
    title,
    body,
    data: {
      kind: REMINDER_KIND,
      doseId: dose.id,
      ownerId,
      fireAt: fireAt.getTime(),
      sig: signature(`${dueAt.getTime()}|${title}|${body}|${mode}`),
    },
  };
}

export interface DesiredOptions {
  /** The phone may schedule exact alarms (it-19 D1). Part of the signature. */
  isExact?: boolean;
  /** Leaves out a catch-up this phone already gave (it-19 D3). */
  isReminded?: IsReminded;
}

/** The reminders that should exist now: inside the horizon, earliest first, capped (D3). */
export function desiredReminders(
  doses: readonly DoseView[],
  ownerId: string,
  now: Date,
  options: DesiredOptions = {},
): PlannedReminder[] {
  const horizon = now.getTime() + REMINDER_HORIZON_MS;
  const byDose = new Map<string, PlannedReminder>();
  for (const dose of doses) {
    if (byDose.has(dose.id)) continue;
    const fireAt = reminderFireAt(dose, ownerId, now, options.isReminded);
    const dueAt = reminderDueAt(dose, ownerId);
    if (fireAt && dueAt && fireAt.getTime() < horizon) {
      byDose.set(dose.id, planned(dose, ownerId, dueAt, fireAt, options.isExact ?? false));
    }
  }
  return [...byDose.values()]
    .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.doseId.localeCompare(b.doseId))
    .slice(0, MAX_SCHEDULED_REMINDERS);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** A notification on the phone as a Medify reminder; null when it is not one of ours. */
export function readScheduled(item: { identifier: string; data: unknown }): ScheduledReminder | null {
  if (!item.identifier.startsWith(REMINDER_ID_PREFIX)) return null;
  const data = typeof item.data === 'object' && item.data !== null ? (item.data as Record<string, unknown>) : {};
  const isOurs = data.kind === REMINDER_KIND;
  return {
    identifier: item.identifier,
    doseId: isOurs ? text(data.doseId) : null,
    ownerId: isOurs ? text(data.ownerId) : null,
    sig: isOurs ? text(data.sig) : null,
  };
}

/**
 * The changes that bring the phone in line with `desired`: every Medify reminder that is not
 * wanted exactly as it is (other account, resolved dose, changed time or text, unreadable) is
 * cancelled, and what is missing is scheduled. Unchanged reminders are left alone.
 */
export function planReminders(
  desired: readonly PlannedReminder[],
  scheduled: readonly ScheduledReminder[],
): ReminderPlan {
  const wanted = new Map(desired.map((r) => [r.identifier, r]));
  const isKept = (s: ScheduledReminder): boolean => {
    const want = wanted.get(s.identifier);
    return want !== undefined && s.sig === want.data.sig && s.ownerId === want.data.ownerId;
  };
  const kept = new Set(scheduled.filter(isKept).map((s) => s.identifier));
  return {
    cancel: scheduled.filter((s) => !kept.has(s.identifier)).map((s) => s.identifier),
    schedule: desired.filter((r) => !kept.has(r.identifier)),
  };
}

function isStale(dose: DoseView | undefined, now: Date): boolean {
  if (!dose || !dose.medication.isActive || RESOLVED.has(dose.state)) return true;
  if (dose.state !== 'notConfirmed') return false;
  // Still useful only while a late confirmation is possible.
  return dose.lateDeadline === undefined || dose.lateDeadline.getTime() <= now.getTime();
}

/**
 * Delivered notifications to take out of the tray (FR-29): the dose was confirmed or skipped,
 * its medicine was stopped, late confirmation has closed, the dose no longer exists in the
 * period read, or the notification is another account's or unreadable.
 */
export function staleDelivered(
  delivered: readonly ScheduledReminder[],
  doses: readonly DoseView[],
  ownerId: string,
  now: Date,
): string[] {
  const byId = new Map(doses.map((d) => [d.id, d]));
  return delivered
    .filter((n) => n.ownerId !== ownerId || n.doseId === null || isStale(byId.get(n.doseId), now))
    .map((n) => n.identifier);
}
