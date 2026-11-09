import {
  deriveState,
  effectiveEvent,
  guardIntervalMs,
  periodOf,
  scheduledAtFor,
  type PreviousConfirmation,
} from '@/domain/dose-rules';
import { filterDosesForDay, generateDay } from '@/domain/regimen';
import { toDayKey } from '@/lib/format';

import type { DoseEvent, DoseSchedule, DoseView, Medicine } from '../types';

/** The part of the store that decides a day's doses. */
export interface DayData {
  medicines: readonly Medicine[];
  events: readonly DoseEvent[];
}

export function doseIdFor(scheduleId: string, day: Date): string {
  return `${scheduleId}@${toDayKey(day)}`;
}

export function parseDoseId(doseId: string): { scheduleId: string; dayKey: string } | null {
  const match = /^(.+)@(\d{4}-\d{2}-\d{2})$/.exec(doseId);
  return match ? { scheduleId: match[1], dayKey: match[2] } : null;
}

interface ScheduledDose {
  schedule: DoseSchedule;
  scheduledAt: Date;
  event?: DoseEvent;
  hasEvent: boolean;
  /** A confirmation was undone and nothing stands now (FR-21a). */
  hasWithdrawnConfirmation: boolean;
}

function eventsFor(events: readonly DoseEvent[], scheduleId: string, dayKey: string): DoseEvent[] {
  return events.filter(
    (e) => e.scheduleId === scheduleId && toDayKey(new Date(e.scheduledFor)) === dayKey,
  );
}

/** Every generated dose of one medicine's schedules on `day`, in time order, with its event. */
function scheduledDoses(
  schedules: readonly DoseSchedule[],
  events: readonly DoseEvent[],
  day: Date,
): ScheduledDose[] {
  const dayKey = toDayKey(day);
  return schedules
    .map((schedule) => {
      const raw = eventsFor(events, schedule.id, dayKey);
      const event = effectiveEvent(raw);
      return {
        schedule,
        scheduledAt: scheduledAtFor(schedule, day),
        event,
        hasEvent: event !== undefined,
        hasWithdrawnConfirmation: !event && raw.some((e) => e.status === 'withdrawn'),
      };
    })
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}

function nextAfter(doses: readonly ScheduledDose[], scheduledAt: Date): Date | null {
  const next = doses.find((d) => d.scheduledAt.getTime() > scheduledAt.getTime());
  return next ? next.scheduledAt : null;
}

/** Latest confirmation of the same medicine on another dose, with its guard end (FR-20b). */
function previousConfirmation(
  doses: readonly ScheduledDose[],
  excludeScheduleId: string,
  now: Date,
): PreviousConfirmation | undefined {
  const confirmations = doses
    .filter(
      (d) =>
        d.schedule.id !== excludeScheduleId &&
        d.event !== undefined &&
        (d.event.status === 'confirmed' || d.event.status === 'confirmedLate') &&
        new Date(d.event.recordedAt).getTime() <= now.getTime(),
    )
    .sort(
      (a, b) =>
        new Date(b.event?.recordedAt ?? 0).getTime() - new Date(a.event?.recordedAt ?? 0).getTime(),
    );
  const latest = confirmations[0];
  if (!latest?.event) return undefined;
  const loggedAt = new Date(latest.event.recordedAt);
  const next = nextAfter(doses, latest.scheduledAt);
  const length = guardIntervalMs(latest.scheduledAt, next);
  return { loggedAt, guardEndsAt: new Date(loggedAt.getTime() + length) };
}

/**
 * One medicine's doses shown on `day` (D3). Guard length and late deadline use every
 * generated dose, so the rules follow the schedule even where a dose is hidden.
 */
function viewsForMedicine(
  medicine: Medicine,
  data: DayData,
  day: Date,
  now: Date,
  companionActiveSince: Date | undefined,
): DoseView[] {
  const generated = generateDay(medicine, day);
  if (!generated) return [];
  const { medication } = generated;
  const doses = scheduledDoses(generated.schedules, data.events, day);
  const shown = filterDosesForDay(medicine, generated, day, doses);
  return shown.map(({ schedule, scheduledAt, event, hasWithdrawnConfirmation }) => {
    const derived = deriveState({
      schedule,
      medication,
      day,
      now,
      nextScheduledAt: nextAfter(doses, scheduledAt),
      latestEvent: event,
      previousConfirmationOfSameMed: previousConfirmation(doses, schedule.id, now),
      hasWithdrawnConfirmation,
      companionActiveSince,
    });
    // Mock limitation (D12): claims are re-derived from the current pairing, so pausing the
    // companion also removes past "was told" lines. The server's record is authoritative.
    const willHearLate =
      derived.state === 'notConfirmed' && derived.companionNotifiedAt !== undefined && companionActiveSince !== undefined;
    return {
      ...derived,
      ...(willHearLate ? { companionWillHearLate: true } : {}),
      id: doseIdFor(schedule.id, day),
      medication,
      schedule,
      scheduledAt,
      period: periodOf(scheduledAt),
      mealRelation: schedule.mealRelation ?? medication.mealRelation,
    };
  });
}

/** The same medicine's guard that is still running at `now` for another dose, if any. */
export function activeGuard(
  data: DayData,
  view: DoseView,
  now: Date,
): PreviousConfirmation | undefined {
  const medicine = data.medicines.find((m) => m.id === view.medication.id);
  const generated = medicine ? generateDay(medicine, view.scheduledAt) : null;
  if (!generated) return undefined;
  const doses = scheduledDoses(generated.schedules, data.events, view.scheduledAt);
  const guard = previousConfirmation(doses, view.schedule.id, now);
  return guard && now.getTime() < guard.guardEndsAt.getTime() ? guard : undefined;
}

/** The medicine a dose id belongs to on its day, whether or not the dose is shown. */
export function medicineForDose(data: DayData, scheduleId: string, day: Date): Medicine | undefined {
  return data.medicines.find((m) =>
    generateDay(m, day)?.schedules.some((s) => s.id === scheduleId),
  );
}

/** Builds every dose shown on `day` with its server-decided state. */
export function buildDayViews(
  data: DayData,
  day: Date,
  now: Date,
  companionActiveSince?: Date,
): DoseView[] {
  return data.medicines.flatMap((m) => viewsForMedicine(m, data, day, now, companionActiveSince));
}
