import type { MedicineInput, Regimen, TimingSlot } from '@/data/types';
import { daysBetween, fromDayKey, isValidDayKey } from '@/lib/dates';
import { formatHHmm, parseTimeInput } from '@/lib/time-input';

import type { MedicineDraft } from './medicine-draft';

export const MAX_NAME = 80;
export const MAX_DOSAGE = 40;
export const MAX_FORM = 30;
export const MAX_TIMES = 8;
export const MAX_STEPS = 10;
export const MAX_STEP_DAYS = 90;
const MAX_DAYS_AHEAD = 365;

const MEALS = ['beforeMeal', 'afterMeal', 'none'];
const PRIORITIES = ['low', 'medium', 'high'];
const WINDOW_NAMES = ['morning', 'afternoon', 'evening'];
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MESSAGES = {
  nameEmpty: 'Enter the medicine name, as written on the label.',
  nameLong: 'Keep the name under 80 characters.',
  dosageEmpty: 'Enter how much you take for one dose, for example 500 mg or 1 tablet.',
  dosageNoNumber: 'Include a number, for example 500 mg or 1 tablet.',
  dosageLong: 'Keep the amount under 40 characters.',
  formLong: 'Keep the form under 30 characters.',
  meal: 'Choose when to take it in relation to meals.',
  duplicate: 'Tick the box to add a second entry, or cancel and edit the existing one.',
  timesNone: 'Add at least one time.',
  timesMany: 'You can add up to 8 times.',
  timeInvalid: 'Enter a time like 8:00 am.',
  windows: 'Choose at least one part of the day.',
  windowTwice: 'You chose the same part of the day twice.',
  startDate: 'Choose the day you start.',
  stepsNone: 'Add at least one step.',
  stepsMany: 'You can add up to 10 steps.',
  firstDose: 'Enter the time of your first dose, like 6:00 am.',
  interval: 'Choose every 4, 6 or 8 hours.',
  priority: 'Choose how soon your companion is told.',
} as const;

export type FieldErrors = Readonly<Record<string, string>>;
export type FormStep = 1 | 2 | 3;

export interface ExistingMedicine {
  id: string;
  name: string;
  dosage: string;
  isActive: boolean;
}

export interface ValidationContext {
  mode: 'add' | 'edit';
  existing: readonly ExistingMedicine[];
  /** Edit mode: the medicine being edited, never counted as its own duplicate (it-2 (h)). */
  currentId?: string;
  /** Edit mode: its stored name. Only a rename to another medicine's name is warned about. */
  originalName?: string;
}

function dosageError(value: string): string | null {
  const v = value.trim();
  if (v.length === 0) return MESSAGES.dosageEmpty;
  if (!/\d/.test(v)) return MESSAGES.dosageNoNumber;
  if (v.length > MAX_DOSAGE) return MESSAGES.dosageLong;
  return null;
}

function nameError(value: string): string | null {
  const v = value.trim();
  if (v.length === 0) return MESSAGES.nameEmpty;
  if (v.length > MAX_NAME) return MESSAGES.nameLong;
  return null;
}

/** An active medicine with the same name (trimmed, any case), for the duplicate warning. */
export function findDuplicate(
  name: string,
  existing: readonly ExistingMedicine[],
  excludeId?: string,
): ExistingMedicine | undefined {
  const key = name.trim().toLowerCase();
  if (key.length === 0) return undefined;
  return existing.find(
    (m) => m.id !== excludeId && m.isActive && m.name.trim().toLowerCase() === key,
  );
}

/**
 * The active medicine this draft name would duplicate (D8 safety warning). Add mode: any.
 * Edit mode (it-2 (h)): only when the name changed, and never the medicine being edited.
 */
export function duplicateFor(name: string, ctx: ValidationContext): ExistingMedicine | undefined {
  if (ctx.mode === 'add') return findDuplicate(name, ctx.existing);
  const isRenamed =
    name.trim().toLowerCase() !== (ctx.originalName ?? '').trim().toLowerCase();
  return isRenamed ? findDuplicate(name, ctx.existing, ctx.currentId) : undefined;
}

function compact(entries: readonly [string, string | null][]): FieldErrors {
  return Object.fromEntries(entries.filter((e): e is [string, string] => e[1] !== null));
}

function detailErrors(draft: MedicineDraft, ctx: ValidationContext): FieldErrors {
  const isDuplicate =
    duplicateFor(draft.name, ctx) !== undefined && !draft.isSeparatePrescription;
  return compact([
    ['name', nameError(draft.name)],
    ['dosage', dosageError(draft.dosage)],
    ['form', draft.form.trim().length > MAX_FORM ? MESSAGES.formLong : null],
    ['meal', draft.mealRelation === null ? MESSAGES.meal : null],
    ['duplicate', isDuplicate ? MESSAGES.duplicate : null],
  ]);
}

function timingErrors(draft: MedicineDraft): [string, string | null][] {
  if (draft.timingKind === 'window') {
    return [['windows', draft.windows.length === 0 ? MESSAGES.windows : null]];
  }
  if (draft.times.length === 0) return [['times', MESSAGES.timesNone]];
  if (draft.times.length > MAX_TIMES) return [['times', MESSAGES.timesMany]];
  const parsed = draft.times.map((t) => parseTimeInput(t.text));
  return parsed.map((time, i): [string, string | null] => {
    if (time === null) return [`time.${i}`, MESSAGES.timeInvalid];
    const isRepeat = parsed.slice(0, i).includes(time);
    return [`time.${i}`, isRepeat ? `You already added ${formatHHmm(time)}.` : null];
  });
}

function stepErrors(draft: MedicineDraft): [string, string | null][] {
  if (draft.steps.length === 0) return [['steps', MESSAGES.stepsNone]];
  if (draft.steps.length > MAX_STEPS) return [['steps', MESSAGES.stepsMany]];
  return draft.steps.flatMap((step, i): [string, string | null][] => {
    const n = i + 1;
    const dosage = dosageError(step.dosage);
    const daysText = step.days.trim();
    const days = Number(daysText);
    const isDaysValid = /^\d+$/.test(daysText) && days >= 1 && days <= MAX_STEP_DAYS;
    return [
      [`step.${i}.dosage`, dosage ? `Step ${n}: ${dosage}` : null],
      [`step.${i}.days`, isDaysValid ? null : `Step ${n}: enter a number of days from 1 to 90.`],
    ];
  });
}

function scheduleErrors(draft: MedicineDraft): FieldErrors {
  if (draft.isAsNeeded) return {};
  switch (draft.frequency) {
    case 'daily':
      return compact(timingErrors(draft));
    case 'alternateDay':
      return compact([
        ['startDate', isValidDayKey(draft.startDate) ? null : MESSAGES.startDate],
        ...timingErrors(draft),
      ]);
    case 'tapering':
      return compact([
        ['startDate', isValidDayKey(draft.taperStart) ? null : MESSAGES.startDate],
        ...stepErrors(draft),
        ...timingErrors(draft),
      ]);
    case 'interval':
      return compact([['firstDose', parseTimeInput(draft.firstDose) ? null : MESSAGES.firstDose]]);
  }
}

/** Errors for one form step, keyed by field ("name", "time.0", "step.1.days", …). */
export function validateDraftStep(
  draft: MedicineDraft,
  step: FormStep,
  ctx: ValidationContext,
): FieldErrors {
  if (step === 1) return detailErrors(draft, ctx);
  if (step === 2) return scheduleErrors(draft);
  return draft.isAsNeeded || draft.priority !== null ? {} : { priority: MESSAGES.priority };
}

/** "Please fix 3 things on this page." */
export function summaryMessage(errors: FieldErrors): string {
  const n = Object.keys(errors).length;
  return `Please fix ${n} ${n === 1 ? 'thing' : 'things'} on this page.`;
}

// ---- Server-side check (the repository re-validates every write) ----

function slotsError(slots: readonly TimingSlot[]): string | null {
  if (slots.length === 0) return MESSAGES.timesNone;
  if (slots.length > MAX_TIMES) return MESSAGES.timesMany;
  const keys = slots.map((s) => (s.timing.kind === 'fixed' ? s.timing.time : s.timing.window));
  const isValid = slots.every((s) =>
    s.timing.kind === 'fixed' ? HH_MM.test(s.timing.time) : WINDOW_NAMES.includes(s.timing.window),
  );
  if (!isValid) return MESSAGES.timeInvalid;
  const repeat = keys.find((k, i) => keys.indexOf(k) !== i);
  if (repeat) {
    return HH_MM.test(repeat) ? `You already added ${formatHHmm(repeat)}.` : MESSAGES.windowTwice;
  }
  return null;
}

function startDateError(key: string, today: Date): string | null {
  if (!isValidDayKey(key)) return MESSAGES.startDate;
  return daysBetween(today, fromDayKey(key)) > MAX_DAYS_AHEAD ? MESSAGES.startDate : null;
}

function regimenError(regimen: Regimen, today: Date): string | null {
  switch (regimen.type) {
    case 'asNeeded':
      return null;
    case 'interval':
      if (![4, 6, 8].includes(regimen.intervalHours)) return MESSAGES.interval;
      return HH_MM.test(regimen.firstDoseTime) ? null : MESSAGES.firstDose;
    case 'daily':
      return slotsError(regimen.slots);
    case 'alternateDay':
      return startDateError(regimen.startDate, today) ?? slotsError(regimen.slots);
    case 'tapering': {
      if (regimen.steps.length === 0) return MESSAGES.stepsNone;
      if (regimen.steps.length > MAX_STEPS) return MESSAGES.stepsMany;
      const stepError = regimen.steps
        .map((s, i) => {
          const dosage = dosageError(s.dosage);
          if (dosage) return `Step ${i + 1}: ${dosage}`;
          const bad = startDateError(s.startDate, today) ?? (isValidDayKey(s.endDate) ? null : 'x');
          const span = bad ? -1 : daysBetween(fromDayKey(s.startDate), fromDayKey(s.endDate)) + 1;
          return span >= 1 && span <= MAX_STEP_DAYS
            ? null
            : `Step ${i + 1}: enter a number of days from 1 to 90.`;
        })
        .find((e) => e !== null);
      // Steps must follow each other: each starts after the one before has ended.
      const overlap = regimen.steps.findIndex(
        (s, i) => i > 0 && s.startDate <= regimen.steps[i - 1].endDate,
      );
      const overlapError =
        overlap > 0
          ? `Step ${overlap + 1}: its dates overlap the step before. Check the dates of each step.`
          : null;
      return stepError ?? overlapError ?? slotsError(regimen.slots);
    }
  }
}

/** The first plain-language problem with a medicine, or null when it can be saved. */
export function validateMedicineInput(input: MedicineInput, today: Date): string | null {
  return (
    nameError(input.name) ??
    dosageError(input.dosage) ??
    (input.form.trim().length > MAX_FORM ? MESSAGES.formLong : null) ??
    (MEALS.includes(input.mealRelation) ? null : MESSAGES.meal) ??
    (PRIORITIES.includes(input.priority) ? null : MESSAGES.priority) ??
    regimenError(input.regimen, today)
  );
}
