import type { DoseView } from '@/data/types';
import {
  desiredReminders,
  planReminders,
  readScheduled,
  reminderId,
  staleDelivered,
  type PlannedReminder,
  type ScheduledReminder,
} from '@/domain/reminders';
import type { DeviceNotification, Notifier } from '@/lib/notifications/notifier';

export function ours(items: readonly DeviceNotification[]): ScheduledReminder[] {
  return items.map(readScheduled).filter((r): r is ScheduledReminder => r !== null);
}

/** Runs a device call; true when it worked. A failing call never stops the others. */
export async function attempt(call: () => Promise<unknown>): Promise<boolean> {
  try {
    await call();
    return true;
  } catch {
    return false;
  }
}

/** The key of "this dose reminded at this due instant" (it-19 D3). */
export function remindedKey(doseId: string, dueAt: Date): string {
  return `${doseId}|${dueAt.getTime()}`;
}

export interface ApplyInput {
  notifier: Notifier;
  doses: readonly DoseView[];
  owner: string;
  now: Date;
  isExact: boolean;
  /** Doses confirmed or skipped on this phone during the run. */
  handled: ReadonlySet<string>;
  /** Doses this phone scheduled a reminder for, as `remindedKey`s. */
  reminded: ReadonlySet<string>;
  onScheduled(reminder: PlannedReminder): void;
  /** False once clear() started: nothing more may be scheduled. */
  isCurrent(): boolean;
}

/**
 * "Already reminded" for the catch-up rule: a reminder this phone scheduled for that dose at
 * that due instant, or one of its notifications still in the tray. One that is still waiting to
 * fire is not "reminded" yet, so it is kept, never cancelled.
 */
function remindedCheck(input: ApplyInput, scheduled: readonly ScheduledReminder[], delivered: readonly ScheduledReminder[]) {
  const pending = new Set(scheduled.map((s) => s.doseId));
  const inTray = new Set(delivered.map((d) => d.doseId));
  return (doseId: string, dueAt: Date) =>
    !pending.has(doseId) && (inTray.has(doseId) || input.reminded.has(remindedKey(doseId, dueAt)));
}

/** Brings the phone's reminders in line with the doses. True when every step worked. */
export async function applyReminders(input: ApplyInput): Promise<boolean> {
  const { notifier, handled } = input;
  const scheduled = ours(await notifier.listScheduled());
  let delivered: ScheduledReminder[] = [];
  // An unreadable tray only risks one repeat reminder, never a missing one.
  await attempt(async () => {
    delivered = ours(await notifier.listDelivered());
  });
  const isReminded = remindedCheck(input, scheduled, delivered);
  const desired = desiredReminders(input.doses, input.owner, input.now, { isExact: input.isExact, isReminded })
    .filter((r) => !handled.has(r.doseId));
  const plan = planReminders(desired, scheduled);
  const toSchedule = new Set(plan.schedule);
  // Kept as they were: on the phone already (also after a restart), so remember them.
  desired.filter((r) => !toSchedule.has(r)).forEach(input.onScheduled);
  let isComplete = true;
  for (const identifier of plan.cancel) {
    if (!input.isCurrent()) return false;
    isComplete = (await attempt(() => notifier.cancel(identifier))) && isComplete;
  }
  for (const reminder of plan.schedule) {
    if (!input.isCurrent()) return false;
    if (handled.has(reminder.doseId)) continue;
    const isScheduled = await attempt(() => notifier.schedule(reminder));
    if (isScheduled) input.onScheduled(reminder);
    isComplete = isScheduled && isComplete;
  }
  // Handled while this run was scheduling: make sure none slipped in.
  for (const doseId of handled) await attempt(() => notifier.cancel(reminderId(doseId)));
  if (!input.isCurrent()) return false;
  const stale = staleDelivered(delivered, input.doses, input.owner, input.now);
  for (const identifier of stale) await attempt(() => notifier.dismiss(identifier));
  return isComplete;
}
