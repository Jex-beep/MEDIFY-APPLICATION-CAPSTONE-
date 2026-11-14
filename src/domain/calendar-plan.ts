import type { DoseTiming, MealRelation, Medicine, RegimenVersion, TaperStep } from '@/data/types';
import { zonedParts, zonedToUtc } from '@/lib/ics/zoned-time';

import { eventDescription, eventSummary } from './calendar-copy';
import { WINDOWS } from './dose-rules';
import { intervalTimes } from './regimen';

/**
 * Which doses go into the calendar file (it-8 D2; FR-42). One recurring event per dose time,
 * per regimen version still to run and per reducing-dose step. Wall-clock times are in the
 * account's timezone, the zone the server schedules in. Pure.
 */

/** A fixed-time dose is a short event; a window dose spans its window (D2). */
export const FIXED_EVENT_MINUTES = 15;

export interface CalendarEventSpec {
  uid: string;
  summary: string;
  description: string;
  /** "yyyy-mm-dd", the first occurrence. */
  startDay: string;
  /** "HH:mm" in the calendar timezone. */
  startTime: string;
  durationMinutes: number;
  intervalDays: 1 | 2;
  /** The last moment an occurrence may start, or null when open-ended. */
  untilUtc: Date | null;
}

export interface PlanInput {
  medicines: readonly Medicine[];
  now: Date;
  timeZone: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');
const hhmmOf = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

function keyToUtcMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDays(key: string, days: number): string {
  const t = new Date(keyToUtcMs(key) + days * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

function daysFrom(a: string, b: string): number {
  return Math.round((keyToUtcMs(b) - keyToUtcMs(a)) / DAY_MS);
}

const laterKey = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: Date | null, b: Date | null) => (a && b ? (a < b ? a : b) : (a ?? b));

/** Ids are reduced to letters, digits and "-" so the UID needs no escaping (D4). */
const safeId = (id: string) => id.replace(/[^A-Za-z0-9-]/g, '');

interface Segment {
  version: RegimenVersion;
  from: Date;
  /** The last moment this version governs a dose: the day before the next one takes over. */
  until: Date | null;
}

/**
 * The version running now, then every version that starts later (D4 "changes start
 * tomorrow"). The next version decides its whole first day (as `versionForDay` does), so a
 * segment ends at 23:59:59 on the day before.
 */
function segmentsOf(medicine: Medicine, now: Date, timeZone: string): Segment[] {
  const at = (v: RegimenVersion) => new Date(v.effectiveFrom);
  const current = [...medicine.versions].reverse().find((v) => at(v) <= now);
  const future = medicine.versions.filter((v) => at(v) > now);
  const chain = current ? [current, ...future] : future;
  return chain.map((version, i) => {
    const next = chain[i + 1];
    const nextDay = next ? zonedParts(at(next), timeZone).dayKey : null;
    return {
      version,
      from: at(version) > now ? at(version) : now,
      until: nextDay ? zonedToUtc(addDays(nextDay, -1), '23:59:59', timeZone) : null,
    };
  });
}

interface DoseTime {
  slotKey: string;
  timing: DoseTiming;
  meal: MealRelation;
}

function doseTimes(medicine: Medicine, version: RegimenVersion): DoseTime[] {
  const { regimen } = version;
  if (regimen.type === 'asNeeded') return [];
  if (regimen.type === 'interval') {
    return intervalTimes(regimen.intervalHours, regimen.firstDoseTime).map((time) => ({
      slotKey: time.replace(':', ''),
      timing: { kind: 'fixed', time },
      meal: medicine.mealRelation,
    }));
  }
  return regimen.slots.map((slot) => ({
    slotKey: slot.id,
    timing: slot.timing,
    meal: slot.mealRelation ?? medicine.mealRelation,
  }));
}

const startOf = (t: DoseTiming) => (t.kind === 'fixed' ? t.time : hhmmOf(WINDOWS[t.window].startMinutes));
const referenceOf = (t: DoseTiming) => (t.kind === 'fixed' ? t.time : hhmmOf(WINDOWS[t.window].endMinutes));

/** The first day whose dose is not over by `from` (D3a: the fixed time, or the window's end). */
function firstDayFor(timing: DoseTiming, from: Date, timeZone: string): string {
  const day = zonedParts(from, timeZone).dayKey;
  const reference = zonedToUtc(day, `${referenceOf(timing)}:00`, timeZone);
  return reference < from ? addDays(day, 1) : day;
}

interface Ctx {
  medicine: Medicine;
  segment: Segment;
  timeZone: string;
  copiedOn: string;
}

function makeSpec(
  ctx: Ctx,
  dose: DoseTime,
  startDay: string,
  intervalDays: 1 | 2,
  step: TaperStep | null,
): CalendarEventSpec | null {
  const { medicine, segment, timeZone } = ctx;
  const stepEnd = step ? zonedToUtc(step.endDate, '23:59:59', timeZone) : null;
  const untilUtc = earlier(segment.until, stepEnd);
  const startTime = startOf(dose.timing);
  if (untilUtc && zonedToUtc(startDay, `${startTime}:00`, timeZone) >= untilUtc) return null;
  const { timing } = dose;
  const window = timing.kind === 'window' ? timing.window : null;
  const parts = [medicine.id, segment.version.id, dose.slotKey, ...(step ? [step.id] : [])];
  return {
    uid: `medify-${parts.map(safeId).join('-')}@medify-schedule`,
    summary: eventSummary(medicine.name, step?.dosage ?? medicine.dosage),
    description: eventDescription({ window, meal: dose.meal, step, copiedOn: ctx.copiedOn }),
    startDay,
    startTime,
    durationMinutes: window
      ? WINDOWS[window].endMinutes - WINDOWS[window].startMinutes
      : FIXED_EVENT_MINUTES,
    intervalDays,
    untilUtc,
  };
}

function specsForSegment(ctx: Ctx): (CalendarEventSpec | null)[] {
  const { regimen } = ctx.segment.version;
  return doseTimes(ctx.medicine, ctx.segment.version).flatMap((dose) => {
    const first = firstDayFor(dose.timing, ctx.segment.from, ctx.timeZone);
    switch (regimen.type) {
      case 'alternateDay': {
        const day = laterKey(first, regimen.startDate);
        const onDay = daysFrom(regimen.startDate, day) % 2 === 0 ? day : addDays(day, 1);
        return [makeSpec(ctx, dose, onDay, 2, null)];
      }
      case 'tapering':
        return regimen.steps
          .filter((step) => step.endDate >= first)
          .map((step) => makeSpec(ctx, dose, laterKey(first, step.startDate), 1, step));
      default:
        return [makeSpec(ctx, dose, first, 1, null)];
    }
  });
}

/** Whether a medicine is still taken with set times now or later (the card shows only then, D7). */
export function hasScheduledTimes(medicine: Medicine, now: Date): boolean {
  if (medicine.stoppedAt !== null) return false;
  const current = [...medicine.versions].reverse().find((v) => new Date(v.effectiveFrom) <= now);
  return medicine.versions
    .filter((v) => v === current || new Date(v.effectiveFrom) > now)
    .some((v) => v.regimen.type !== 'asNeeded');
}

/** Every calendar event for the medicines still taken, excluding as-needed ones (D2). */
export function planCalendar({ medicines, now, timeZone }: PlanInput): CalendarEventSpec[] {
  const copiedOn = zonedParts(now, timeZone).dayKey;
  return medicines
    .filter((m) => m.stoppedAt === null)
    .flatMap((medicine) =>
      segmentsOf(medicine, now, timeZone).flatMap((segment) =>
        specsForSegment({ medicine, segment, timeZone, copiedOn }),
      ),
    )
    .filter((spec): spec is CalendarEventSpec => spec !== null);
}
