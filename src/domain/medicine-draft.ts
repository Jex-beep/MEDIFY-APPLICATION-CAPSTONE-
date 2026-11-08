import type {
  DayKey,
  IntervalHours,
  MealRelation,
  Medicine,
  MedicineInput,
  PeriodOfDay,
  Priority,
  Regimen,
  TimingSlot,
} from '@/data/types';
import { addDays, daysBetween, fromDayKey, toDayKey } from '@/lib/dates';
import { formatHHmm, parseTimeInput } from '@/lib/time-input';

import { PERIOD_ORDER } from './dose-rules';
import { intervalTimes, isAlternateDayOn } from './regimen';

export type Frequency = 'daily' | 'alternateDay' | 'tapering' | 'interval';
export type TimingKind = 'fixed' | 'window';

export interface DraftTime {
  key: string;
  /** As typed, e.g. "8:00 am". */
  text: string;
}

export interface DraftStep {
  key: string;
  dosage: string;
  /** As typed; 1–90. */
  days: string;
}

/** What the add / edit form holds. Text stays as typed until the medicine is saved. */
export interface MedicineDraft {
  name: string;
  dosage: string;
  form: string;
  mealRelation: MealRelation | null;
  isAsNeeded: boolean;
  frequency: Frequency;
  timingKind: TimingKind;
  times: DraftTime[];
  windows: PeriodOfDay[];
  /** Every other day: the first dose day. */
  startDate: DayKey;
  /** Reducing dose: the day the first step starts. */
  taperStart: DayKey;
  steps: DraftStep[];
  intervalHours: IntervalHours;
  firstDose: string;
  priority: Priority | null;
  /** Ticked "This is a separate prescription" for a duplicate name (D8). */
  isSeparatePrescription: boolean;
  /** Source of keys for new rows. */
  keySeq: number;
}

const DEFAULT_TIME = '08:00';
const DEFAULT_FIRST_DOSE = '06:00';
const DEFAULT_INTERVAL: IntervalHours = 8;
const PREVIEW_COUNT = 3;
const MAX_DAYS_SCAN = 7;

/** "8:00 am" with a plain space, for text fields. */
export function timeText(hhmm: string): string {
  return formatHHmm(hhmm).replace(' ', ' ');
}

export function emptyDraft(today: Date): MedicineDraft {
  const key = toDayKey(today);
  return {
    name: '',
    dosage: '',
    form: '',
    mealRelation: null,
    isAsNeeded: false,
    frequency: 'daily',
    timingKind: 'fixed',
    times: [{ key: 't0', text: timeText(DEFAULT_TIME) }],
    windows: [],
    startDate: key,
    taperStart: key,
    steps: [{ key: 's0', dosage: '', days: '7' }],
    intervalHours: DEFAULT_INTERVAL,
    firstDose: timeText(DEFAULT_FIRST_DOSE),
    priority: 'medium',
    isSeparatePrescription: false,
    keySeq: 1,
  };
}

function slotsToDraft(slots: readonly TimingSlot[]): Pick<MedicineDraft, 'timingKind' | 'times' | 'windows'> {
  const fixed = slots.flatMap((s) => (s.timing.kind === 'fixed' ? [s.timing.time] : []));
  const windows = slots.flatMap((s) => (s.timing.kind === 'window' ? [s.timing.window] : []));
  if (windows.length > 0 && fixed.length === 0) {
    return { timingKind: 'window', times: [{ key: 't0', text: timeText(DEFAULT_TIME) }], windows };
  }
  const times = [...fixed].sort().map((t, i) => ({ key: `t${i}`, text: timeText(t) }));
  return { timingKind: 'fixed', times, windows: [] };
}

/**
 * The form's starting values for an existing medicine. Uses the pending version if there is
 * one (so a second edit the same day starts from it). Per-time meal overrides are dropped:
 * the form only has one meal instruction per medicine (deferred).
 */
export function draftFromMedicine(medicine: Medicine, now: Date): MedicineDraft {
  const version = medicine.versions[medicine.versions.length - 1];
  const base: MedicineDraft = {
    ...emptyDraft(now),
    name: medicine.name,
    dosage: medicine.dosage,
    form: medicine.form,
    mealRelation: medicine.mealRelation,
    priority: version.priority,
    keySeq: 100,
  };
  const { regimen } = version;
  switch (regimen.type) {
    case 'asNeeded':
      return { ...base, isAsNeeded: true };
    case 'interval':
      return {
        ...base,
        frequency: 'interval',
        intervalHours: regimen.intervalHours,
        firstDose: timeText(regimen.firstDoseTime),
      };
    case 'daily':
      return { ...base, ...slotsToDraft(regimen.slots) };
    case 'alternateDay':
      return {
        ...base,
        ...slotsToDraft(regimen.slots),
        frequency: 'alternateDay',
        startDate: regimen.startDate,
      };
    case 'tapering':
      return {
        ...base,
        ...slotsToDraft(regimen.slots),
        frequency: 'tapering',
        taperStart: regimen.steps[0]?.startDate ?? base.taperStart,
        steps: regimen.steps.map((s, i) => ({
          key: `s${i}`,
          dosage: s.dosage,
          days: String(daysBetween(fromDayKey(s.startDate), fromDayKey(s.endDate)) + 1),
        })),
      };
  }
}

export interface DayRange {
  startDate: DayKey;
  endDate: DayKey;
}

/** Contiguous date ranges for the steps; null from the first step without a valid day count. */
export function taperRanges(taperStart: DayKey, steps: readonly Pick<DraftStep, 'days'>[]) {
  return steps.reduce<{ ranges: (DayRange | null)[]; next: Date | null }>(
    (acc, step) => {
      const days = Number(step.days.trim());
      if (!acc.next || !/^\d+$/.test(step.days.trim()) || days < 1) {
        return { ranges: [...acc.ranges, null], next: null };
      }
      const end = addDays(acc.next, days - 1);
      return {
        ranges: [...acc.ranges, { startDate: toDayKey(acc.next), endDate: toDayKey(end) }],
        next: addDays(end, 1),
      };
    },
    { ranges: [], next: fromDayKey(taperStart) },
  ).ranges;
}

/** The next three dose days of an every-other-day schedule, from today or the start date. */
export function previewDays(startDate: DayKey, today: Date): Date[] {
  const start = fromDayKey(startDate);
  const from = daysBetween(today, start) > 0 ? start : today;
  return Array.from({ length: MAX_DAYS_SCAN }, (_, i) => addDays(from, i))
    .filter((d) => isAlternateDayOn(startDate, d))
    .slice(0, PREVIEW_COUNT);
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** "Your doses each day: 6:00 am, 2:00 pm and 10:00 pm." or null for an invalid time. */
export function intervalPreview(hours: IntervalHours, firstDoseText: string): string | null {
  const first = parseTimeInput(firstDoseText);
  if (!first) return null;
  return `Your doses each day: ${joinList(intervalTimes(hours, first).map(formatHHmm))}.`;
}

function draftSlots(draft: MedicineDraft): TimingSlot[] {
  if (draft.timingKind === 'window') {
    return PERIOD_ORDER.filter((p) => draft.windows.includes(p)).map((window) => ({
      id: `draft-${window}`,
      timing: { kind: 'window', window },
    }));
  }
  return draft.times
    .map((t) => parseTimeInput(t.text))
    .filter((t): t is string => t !== null)
    .sort()
    .map((time) => ({ id: `draft-${time}`, timing: { kind: 'fixed', time } }));
}

function draftRegimen(draft: MedicineDraft): Regimen {
  if (draft.isAsNeeded) return { type: 'asNeeded' };
  switch (draft.frequency) {
    case 'daily':
      return { type: 'daily', slots: draftSlots(draft) };
    case 'alternateDay':
      return { type: 'alternateDay', startDate: draft.startDate, slots: draftSlots(draft) };
    case 'interval':
      return {
        type: 'interval',
        intervalHours: draft.intervalHours,
        firstDoseTime: parseTimeInput(draft.firstDose) ?? '',
      };
    case 'tapering': {
      const ranges = taperRanges(draft.taperStart, draft.steps);
      const steps = draft.steps.flatMap((s, i) => {
        const range = ranges[i];
        return range ? [{ id: `draft-${s.key}`, dosage: s.dosage.trim(), ...range }] : [];
      });
      return { type: 'tapering', steps, slots: draftSlots(draft) };
    }
  }
}

/**
 * The input the repository validates. Ids are placeholders: the repository assigns real ids
 * when it creates a version. As-needed medicines store priority 'medium' (D8).
 */
export function inputFromDraft(draft: MedicineDraft): MedicineInput {
  return {
    name: draft.name.trim(),
    dosage: draft.dosage.trim(),
    form: draft.form.trim(),
    mealRelation: draft.mealRelation ?? 'none',
    priority: draft.isAsNeeded ? 'medium' : (draft.priority ?? 'medium'),
    regimen: draftRegimen(draft),
  };
}
