import type {
  DoseSchedule,
  IntervalHours,
  Medication,
  Medicine,
  RegimenVersion,
  TaperStep,
} from '@/data/types';
import { addDays, daysBetween, fromDayKey, toDayKey } from '@/lib/dates';

import { endOfDay, graceEndsAt, scheduledAtFor, startOfDay, WINDOWS } from './dose-rules';

const HOURS_PER_DAY = 24;
const DEFAULT_HORIZON_DAYS = 14;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function time(ms: string | Date): number {
  return typeof ms === 'string' ? new Date(ms).getTime() : ms.getTime();
}

/** The version that decides `day`: the last one that starts before the day ends, if any. */
export function versionForDay(medicine: Medicine, day: Date): RegimenVersion | undefined {
  const end = endOfDay(day).getTime();
  return [...medicine.versions].reverse().find((v) => time(v.effectiveFrom) < end);
}

/** Daily "HH:mm" times for an interval regimen, wrapping past midnight, sorted (FR-11). */
export function intervalTimes(intervalHours: IntervalHours, firstDoseTime: string): string[] {
  const [h, m] = firstDoseTime.split(':').map(Number);
  const count = HOURS_PER_DAY / intervalHours;
  return Array.from({ length: count }, (_, k) => (h + k * intervalHours) % HOURS_PER_DAY)
    .map((hour) => `${pad(hour)}:${pad(m)}`)
    .sort();
}

/** One day on, one day off, counted from `startDate`. Nothing before the start. */
export function isAlternateDayOn(startDate: string, day: Date): boolean {
  const diff = daysBetween(fromDayKey(startDate), day);
  return diff >= 0 && diff % 2 === 0;
}

/** The reducing-dose step that covers `day` (end date inclusive), if any. */
export function taperStepOn(steps: readonly TaperStep[], day: Date): TaperStep | undefined {
  const key = toDayKey(day);
  return steps.find((s) => s.startDate <= key && key <= s.endDate);
}

export interface GeneratedDay {
  medication: Medication;
  schedules: DoseSchedule[];
  /** When the version starts on this day, doses that end before it are hidden (D3a). */
  cutoff: Date | null;
  /**
   * The stop that Start again ended, when the cutoff comes from a restart (D16). A dose before
   * the cutoff whose grace ended before this stop was missed, not stopped, so it stays shown.
   */
  resumedAfterStopAt: Date | null;
}

/**
 * Interval dose ids depend only on the medicine and the time ("med-3~0600"), not on the
 * version, so a dose recorded before a stop or an edit still matches afterwards.
 */
function intervalScheduleId(medicineId: string, time: string): string {
  return `${medicineId}~${time.replace(':', '')}`;
}

function schedulesFor(medicine: Medicine, version: RegimenVersion, day: Date): DoseSchedule[] {
  const { regimen } = version;
  const fromSlots = (): DoseSchedule[] =>
    'slots' in regimen
      ? regimen.slots.map((slot) => ({
          id: slot.id,
          medicationId: medicine.id,
          timing: slot.timing,
          mealRelation: slot.mealRelation,
        }))
      : [];
  switch (regimen.type) {
    case 'daily':
      return fromSlots();
    case 'alternateDay':
      return isAlternateDayOn(regimen.startDate, day) ? fromSlots() : [];
    case 'tapering':
      return taperStepOn(regimen.steps, day) ? fromSlots() : [];
    case 'interval':
      return intervalTimes(regimen.intervalHours, regimen.firstDoseTime).map((t) => ({
        id: intervalScheduleId(medicine.id, t),
        medicationId: medicine.id,
        timing: { kind: 'fixed', time: t },
      }));
    case 'asNeeded':
      return [];
  }
}

function resolvedMedication(medicine: Medicine, version: RegimenVersion, day: Date): Medication {
  const { regimen } = version;
  const step = regimen.type === 'tapering' ? taperStepOn(regimen.steps, day) : undefined;
  return {
    id: medicine.id,
    accountId: medicine.accountId,
    name: medicine.name,
    dosage: step?.dosage ?? medicine.dosage,
    form: medicine.form,
    regimenType: regimen.type,
    priority: version.priority,
    mealRelation: medicine.mealRelation,
    isAsNeeded: regimen.type === 'asNeeded',
    isActive: medicine.stoppedAt === null,
    intervalHours: regimen.type === 'interval' ? regimen.intervalHours : undefined,
  };
}

/** Every dose a medicine's regimen generates on `day`, before the D3 filter. */
export function generateDay(medicine: Medicine, day: Date): GeneratedDay | null {
  const version = versionForDay(medicine, day);
  if (!version) return null;
  const effectiveFrom = new Date(version.effectiveFrom);
  const startsToday = effectiveFrom.getTime() >= startOfDay(day).getTime();
  return {
    medication: resolvedMedication(medicine, version, day),
    schedules: schedulesFor(medicine, version, day),
    cutoff: startsToday ? effectiveFrom : null,
    resumedAfterStopAt:
      startsToday && version.resumedAfterStopAt ? new Date(version.resumedAfterStopAt) : null,
  };
}

/** The time a dose is measured against: the fixed time, or the end of its window. */
export function doseReferenceTime(schedule: DoseSchedule, day: Date): Date {
  const { timing } = schedule;
  if (timing.kind === 'fixed') return scheduledAtFor(schedule, day);
  const d = startOfDay(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, WINDOWS[timing.window].endMinutes);
}

export interface CandidateDose {
  schedule: DoseSchedule;
  hasEvent: boolean;
}

/**
 * Which generated doses appear on `day` (D3, safety-critical). A dose with an event is always
 * shown. Otherwise: not an as-needed medicine; not before the version's activation cutoff
 * (unless a restart's cutoff and the dose was already missed before the stop, D16);
 * not after a stop (on the stop day only doses whose grace ended before the stop remain).
 */
export function filterDosesForDay<T extends CandidateDose>(
  medicine: Medicine,
  generated: GeneratedDay,
  day: Date,
  doses: readonly T[],
): T[] {
  const { medication, cutoff, resumedAfterStopAt } = generated;
  const stoppedAt = medicine.stoppedAt ? new Date(medicine.stoppedAt) : null;
  const wasMissedBeforeStop = (dose: T) =>
    resumedAfterStopAt !== null &&
    graceEndsAt(dose.schedule, day, medication.priority).getTime() <= resumedAfterStopAt.getTime();
  return doses.filter((dose) => {
    if (dose.hasEvent) return true;
    if (medication.isAsNeeded) return false;
    if (cutoff && doseReferenceTime(dose.schedule, day).getTime() < cutoff.getTime()) {
      return wasMissedBeforeStop(dose);
    }
    if (stoppedAt) {
      if (stoppedAt.getTime() < startOfDay(day).getTime()) return false;
      if (stoppedAt.getTime() < endOfDay(day).getTime()) {
        const grace = graceEndsAt(dose.schedule, day, medication.priority);
        return grace.getTime() <= stoppedAt.getTime();
      }
    }
    return true;
  });
}

/**
 * The next dose still to come at or after `from` within the horizon (14 days by default),
 * as its scheduled time. A window dose counts while its window is still open.
 */
export function nextDoseAt(
  medicine: Medicine,
  from: Date,
  horizonDays: number = DEFAULT_HORIZON_DAYS,
): Date | null {
  if (medicine.stoppedAt && time(medicine.stoppedAt) <= from.getTime()) return null;
  const today = startOfDay(from);
  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const day = addDays(today, offset);
    const generated = generateDay(medicine, day);
    if (!generated) continue;
    const candidates = generated.schedules.map((schedule) => ({ schedule, hasEvent: false }));
    const upcoming = filterDosesForDay(medicine, generated, day, candidates)
      .filter((d) => doseReferenceTime(d.schedule, day).getTime() >= from.getTime())
      .map((d) => scheduledAtFor(d.schedule, day))
      .sort((a, b) => a.getTime() - b.getTime());
    if (upcoming.length > 0) return upcoming[0];
  }
  return null;
}
