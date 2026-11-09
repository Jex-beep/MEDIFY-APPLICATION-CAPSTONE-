import type {
  DoseCardState,
  DoseEvent,
  DoseSchedule,
  Medication,
  PeriodOfDay,
  Priority,
} from '@/data/types';
import type { TimeRange } from '@/lib/format';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Grace period after the scheduled time before a dose counts as not confirmed (FR-31). */
export const GRACE_MINUTES: Readonly<Record<Priority, number>> = {
  high: 15,
  medium: 30,
  low: 60,
};

/** Parts of the day (FR-10, provisional values). Minutes since midnight. */
export const WINDOWS: Readonly<Record<PeriodOfDay, TimeRange>> = {
  morning: { startMinutes: 6 * 60, endMinutes: 11 * 60 },
  afternoon: { startMinutes: 11 * 60, endMinutes: 17 * 60 },
  evening: { startMinutes: 17 * 60, endMinutes: 22 * 60 },
};

export const PERIOD_ORDER: readonly PeriodOfDay[] = ['morning', 'afternoon', 'evening'];

/** The confirm button opens this long before a fixed-time dose (FR-20d). */
export const OPENS_BEFORE_MINUTES = 60;
/** Longest guard interval after a confirmation (FR-20). */
export const MAX_GUARD_MS = 2 * HOUR_MS;

export function startOfDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

export function endOfDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
}

function atMinutes(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
}

function parseHHmm(time: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) {
    throw new Error(`Expected a time as HH:mm, got "${time}"`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Part of the day a scheduled time belongs to.
 * Assumption: times before 06:00 count as morning and 22:00 or later as evening,
 * because the spec's windows do not cover the night.
 */
export function periodOf(scheduledAt: Date): PeriodOfDay {
  const minutes = scheduledAt.getHours() * 60 + scheduledAt.getMinutes();
  if (minutes < WINDOWS.afternoon.startMinutes) return 'morning';
  if (minutes < WINDOWS.evening.startMinutes) return 'afternoon';
  return 'evening';
}

/** Scheduled time on `day`: the fixed time, or the start of the window. */
export function scheduledAtFor(schedule: DoseSchedule, day: Date): Date {
  const { timing } = schedule;
  if (timing.kind === 'fixed') return atMinutes(day, parseHHmm(timing.time));
  return atMinutes(day, WINDOWS[timing.window].startMinutes);
}

/** When the confirm button opens: fixed time minus 60 min, or the window start (FR-20d). */
export function opensAt(schedule: DoseSchedule, day: Date): Date {
  const { timing } = schedule;
  if (timing.kind === 'fixed') {
    return atMinutes(day, parseHHmm(timing.time) - OPENS_BEFORE_MINUTES);
  }
  return atMinutes(day, WINDOWS[timing.window].startMinutes);
}

/** Scheduled time (or window end) plus the grace minutes for the priority (FR-31). */
export function graceEndsAt(schedule: DoseSchedule, day: Date, priority: Priority): Date {
  const { timing } = schedule;
  const baseMinutes =
    timing.kind === 'fixed' ? parseHHmm(timing.time) : WINDOWS[timing.window].endMinutes;
  return atMinutes(day, baseMinutes + GRACE_MINUTES[priority]);
}

/**
 * Guard length (FR-20, FR-20a): the shorter of two hours or half the scheduled interval
 * between this dose and the next dose of the same medicine; two hours if there is none.
 * The length comes from the schedule; the guard itself runs from the confirmation time.
 */
export function guardIntervalMs(scheduledAt: Date, nextScheduledAt: Date | null): number {
  if (!nextScheduledAt) return MAX_GUARD_MS;
  const half = (nextScheduledAt.getTime() - scheduledAt.getTime()) / 2;
  return Math.max(0, Math.min(MAX_GUARD_MS, half));
}

/** Late confirmation closes at the next dose of the same medicine or the end of the day (FR-30b). */
export function lateDeadline(nextScheduledAt: Date | null, day: Date): Date {
  const dayEnd = endOfDay(day);
  if (!nextScheduledAt) return dayEnd;
  return nextScheduledAt.getTime() < dayEnd.getTime() ? nextScheduledAt : dayEnd;
}

/**
 * The event that currently decides a dose: each `withdrawn` event cancels the
 * most recent event still standing before it.
 */
export function effectiveEvent(events: readonly DoseEvent[]): DoseEvent | undefined {
  const sorted = [...events].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );
  const standing = sorted.reduce<DoseEvent[]>(
    (stack, event) => (event.status === 'withdrawn' ? stack.slice(0, -1) : [...stack, event]),
    [],
  );
  return standing[standing.length - 1];
}

export interface PreviousConfirmation {
  loggedAt: Date;
  guardEndsAt: Date;
}

export interface DeriveStateInput {
  schedule: DoseSchedule;
  medication: Medication;
  day: Date;
  now: Date;
  /** Next scheduled dose of the same medicine after this one, or null. */
  nextScheduledAt: Date | null;
  /** Effective (non-withdrawn) event for this dose. */
  latestEvent?: DoseEvent;
  /** Latest confirmation of the same medicine for another dose (FR-20b: guard is per medicine). */
  previousConfirmationOfSameMed?: PreviousConfirmation;
  /**
   * True when this dose had a confirmation that was withdrawn (Undo) and no event stands now.
   * A withdrawal after grace does not alert retroactively (FR-21a, FR-30a).
   */
  hasWithdrawnConfirmation?: boolean;
  /**
   * Since when a companion has been alerted (it-4 D12). Undefined means no active companion,
   * so no card may claim one was told. A dose whose grace ended before it was never alerted.
   */
  companionActiveSince?: Date;
}

/** The mock's "your companion was told at" time: grace end, only if a companion was active then. */
function notifiedAt(graceEnds: Date, at: Date, activeSince: Date | undefined): { companionNotifiedAt?: Date } {
  if (!activeSince || graceEnds.getTime() < activeSince.getTime()) return {};
  return { companionNotifiedAt: at };
}

export interface DerivedDose {
  state: DoseCardState;
  opensAt: Date;
  graceEndsAt: Date;
  loggedAt?: Date;
  guardEndsAt?: Date;
  lateDeadline?: Date;
  companionNotifiedAt?: Date;
  blockedByLoggedAt?: Date;
  /** Late confirmation opens here, when the same medicine's guard is still running (D14). */
  lateOpensAt?: Date;
}

/**
 * Decides a dose card's state. Precedence:
 * 1. the latest non-withdrawn event (skipped / confirmedLate / notConfirmed / confirmed),
 * 2. confirmed → loggedRecently while the guard runs, then confirmed,
 * 3. no event after an Undo: guardBlocked / due until the late deadline, then notConfirmed
 *    without a companion alert,
 * 4. no event: past grace → notConfirmed; before opening → notYetOpen;
 *    same medicine's guard active → guardBlocked; otherwise due.
 */
export function deriveState(input: DeriveStateInput): DerivedDose {
  const { schedule, medication, day, now, nextScheduledAt, latestEvent } = input;
  const base = {
    opensAt: opensAt(schedule, day),
    graceEndsAt: graceEndsAt(schedule, day, medication.priority),
  };
  const deadline = lateDeadline(nextScheduledAt, day);
  const guard = input.previousConfirmationOfSameMed;
  const isGuardActive = guard !== undefined && now.getTime() < guard.guardEndsAt.getTime();
  // A not-confirmed dose can be confirmed late only after the guard ends (D14).
  const lateWait = isGuardActive ? { lateOpensAt: guard.guardEndsAt } : {};
  const since = input.companionActiveSince;

  if (latestEvent) {
    const recordedAt = new Date(latestEvent.recordedAt);
    switch (latestEvent.status) {
      case 'skipped':
        return { ...base, state: 'skipped', loggedAt: recordedAt };
      case 'confirmedLate':
        // The mock assumes the companion was told when grace ended (as for notConfirmed).
        return {
          ...base,
          state: 'confirmedLate',
          loggedAt: recordedAt,
          ...notifiedAt(base.graceEndsAt, base.graceEndsAt, since),
        };
      case 'notConfirmed':
        return {
          ...base,
          state: 'notConfirmed',
          ...notifiedAt(base.graceEndsAt, recordedAt, since),
          lateDeadline: deadline,
          ...lateWait,
        };
      case 'confirmed': {
        const guardEndsAt = new Date(
          recordedAt.getTime() + guardIntervalMs(scheduledAtFor(schedule, day), nextScheduledAt),
        );
        const state = now.getTime() < guardEndsAt.getTime() ? 'loggedRecently' : 'confirmed';
        return { ...base, state, loggedAt: recordedAt, guardEndsAt };
      }
      case 'withdrawn':
        // effectiveEvent never returns a withdrawn event; fall through to no-event rules.
        break;
    }
  }

  const guardBlocked = (): DerivedDose | null =>
    guard && isGuardActive
      ? {
          ...base,
          state: 'guardBlocked',
          blockedByLoggedAt: guard.loggedAt,
          guardEndsAt: guard.guardEndsAt,
        }
      : null;

  if (input.hasWithdrawnConfirmation) {
    // Undone confirmation: no grace check and no retroactive alert. The dose stays
    // confirmable or skippable until the late deadline, then is simply not confirmed.
    if (now.getTime() >= deadline.getTime()) return { ...base, state: 'notConfirmed' };
    return guardBlocked() ?? { ...base, state: 'due' };
  }

  if (now.getTime() >= base.graceEndsAt.getTime()) {
    return {
      ...base,
      state: 'notConfirmed',
      ...notifiedAt(base.graceEndsAt, base.graceEndsAt, since),
      lateDeadline: deadline,
      ...lateWait,
    };
  }
  if (now.getTime() < base.opensAt.getTime()) {
    return { ...base, state: 'notYetOpen' };
  }
  return guardBlocked() ?? { ...base, state: 'due' };
}
