import {
  deriveState,
  effectiveEvent,
  guardIntervalMs,
  periodOf,
  scheduledAtFor,
  type PreviousConfirmation,
} from '@/domain/dose-rules';
import { toDayKey } from '@/lib/format';

import type { DoseEvent, DoseSchedule, DoseView, Medication } from '../types';

import type { ScenarioData } from './scenarios';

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
  /** A confirmation was undone and nothing stands now (FR-21a). */
  hasWithdrawnConfirmation: boolean;
}

function eventsFor(events: readonly DoseEvent[], scheduleId: string, dayKey: string): DoseEvent[] {
  return events.filter(
    (e) => e.scheduleId === scheduleId && toDayKey(new Date(e.scheduledFor)) === dayKey,
  );
}

/** One medicine's doses on `day`, in time order, each with its effective event. */
function scheduledDosesFor(data: ScenarioData, medicationId: string, day: Date): ScheduledDose[] {
  const dayKey = toDayKey(day);
  return data.schedules
    .filter((s) => s.medicationId === medicationId)
    .map((schedule) => {
      const raw = eventsFor(data.events, schedule.id, dayKey);
      const event = effectiveEvent(raw);
      return {
        schedule,
        scheduledAt: scheduledAtFor(schedule, day),
        event,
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

function viewsForMedication(
  medication: Medication,
  data: ScenarioData,
  day: Date,
  now: Date,
): DoseView[] {
  const doses = scheduledDosesFor(data, medication.id, day);
  return doses.map(({ schedule, scheduledAt, event, hasWithdrawnConfirmation }) => {
    const derived = deriveState({
      schedule,
      medication,
      day,
      now,
      nextScheduledAt: nextAfter(doses, scheduledAt),
      latestEvent: event,
      previousConfirmationOfSameMed: previousConfirmation(doses, schedule.id, now),
      hasWithdrawnConfirmation,
    });
    return {
      ...derived,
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
  data: ScenarioData,
  view: DoseView,
  now: Date,
): PreviousConfirmation | undefined {
  const doses = scheduledDosesFor(data, view.medication.id, view.scheduledAt);
  const guard = previousConfirmation(doses, view.schedule.id, now);
  return guard && now.getTime() < guard.guardEndsAt.getTime() ? guard : undefined;
}

/** Builds every scheduled dose of `day` with its server-decided state. */
export function buildDayViews(data: ScenarioData, day: Date, now: Date): DoseView[] {
  return data.medications
    .filter((m) => m.isActive && !m.isAsNeeded)
    .flatMap((m) => viewsForMedication(m, data, day, now));
}
