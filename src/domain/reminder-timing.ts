import type { DoseCardState, DoseView } from '@/data/types';

/**
 * When a dose reminder fires (it-10 D2, it-19 D3). The due instant comes from the server's
 * dose row, never from wall-clock times.
 *
 * Near the due time two rules apply:
 *  - nothing is ever scheduled at or before now: the earliest fire instant is now + lead;
 *  - catch-up: a dose whose due instant passed less than two minutes ago, while a slow sync
 *    was running (an edit made just before the dose), still gets one reminder, unless this phone
 *    already reminded that dose at that due instant.
 * Known limit: if the app restarts within two minutes after a reminder fired and was swiped
 * away, the phone has no record of it and one repeat reminder is possible. A reminder never
 * records a dose, so this is harmless.
 */

export const REMINDER_CATCH_UP_MS = 2 * 60_000;
export const REMINDER_MIN_LEAD_MS = 2_000;

/** True when this phone already reminded this dose at this due instant. */
export type IsReminded = (doseId: string, dueAt: Date) => boolean;

const REMINDABLE: ReadonlySet<DoseCardState> = new Set(['notYetOpen', 'due', 'guardBlocked']);

/**
 * The instant this dose is due to be reminded, or null for no reminder: the scheduled instant
 * (a window dose: the window's opening). A dose blocked by the duplicate guard waits for the
 * guard to end, and gets none if that is not before its grace deadline (C75).
 */
export function reminderDueAt(dose: DoseView, ownerId: string): Date | null {
  const { medication } = dose;
  if (!medication.isActive || medication.isAsNeeded || medication.accountId !== ownerId) return null;
  if (!REMINDABLE.has(dose.state)) return null;
  const scheduled = dose.scheduledAt.getTime();
  const guardEnd = dose.state === 'guardBlocked' ? (dose.guardEndsAt?.getTime() ?? scheduled) : scheduled;
  const due = Math.max(scheduled, guardEnd);
  if (!Number.isFinite(due)) return null;
  if (due > scheduled && due >= dose.graceEndsAt.getTime()) return null;
  return new Date(due);
}

/** When this dose's reminder should fire, or null for none. Always later than `now`. */
export function reminderFireAt(
  dose: DoseView,
  ownerId: string,
  now: Date,
  isReminded: IsReminded = () => false,
): Date | null {
  const dueAt = reminderDueAt(dose, ownerId);
  if (!dueAt) return null;
  const due = dueAt.getTime();
  const earliest = now.getTime() + REMINDER_MIN_LEAD_MS;
  if (due > now.getTime()) return new Date(Math.max(due, earliest));
  if (due <= now.getTime() - REMINDER_CATCH_UP_MS) return null;
  return isReminded(dose.id, dueAt) ? null : new Date(earliest);
}
