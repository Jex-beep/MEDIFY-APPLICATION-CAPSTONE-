import { isValidDayKey } from '@/lib/dates';

import type { IntervalHours, Regimen, TaperStep, TimingSlot } from '../types';

import { hhmm, isRow, oneOf, PERIODS } from './row-guards';

const MEAL_CAMEL = ['beforeMeal', 'afterMeal', 'none'] as const;

function parseSlot(value: unknown): TimingSlot | null {
  if (!isRow(value) || typeof value.id !== 'string' || !isRow(value.timing)) return null;
  const { timing } = value;
  const meal = value.mealRelation === undefined ? undefined : oneOf(value.mealRelation, MEAL_CAMEL);
  if (value.mealRelation !== undefined && !meal) return null;
  const withMeal = meal ? { mealRelation: meal } : {};
  if (timing.kind === 'fixed') {
    const time = hhmm(timing.time);
    return time ? { id: value.id, timing: { kind: 'fixed', time }, ...withMeal } : null;
  }
  if (timing.kind === 'window') {
    const window = oneOf(timing.window, PERIODS);
    return window ? { id: value.id, timing: { kind: 'window', window }, ...withMeal } : null;
  }
  return null;
}

function parseStep(value: unknown): TaperStep | null {
  if (!isRow(value)) return null;
  const { id, dosage, startDate, endDate } = value;
  if (typeof id !== 'string' || typeof dosage !== 'string' || dosage.trim().length === 0) {
    return null;
  }
  if (typeof startDate !== 'string' || typeof endDate !== 'string') return null;
  if (!isValidDayKey(startDate) || !isValidDayKey(endDate) || endDate < startDate) return null;
  return { id, dosage, startDate, endDate };
}

/** Every item parsed, or null when any one fails. */
function all<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed = value.map(parse);
  return parsed.every((p): p is T => p !== null) ? parsed : null;
}

function intervalHoursOf(value: unknown): IntervalHours | null {
  return value === 4 || value === 6 || value === 8 ? value : null;
}

/** The domain Regimen JSON stored in medication_regimen_versions, validated. */
export function parseRegimen(value: unknown): Regimen | null {
  if (!isRow(value)) return null;
  switch (value.type) {
    case 'asNeeded':
      return { type: 'asNeeded' };
    case 'interval': {
      const intervalHours = intervalHoursOf(value.intervalHours);
      const firstDoseTime = hhmm(value.firstDoseTime);
      return intervalHours && firstDoseTime ? { type: 'interval', intervalHours, firstDoseTime } : null;
    }
    case 'daily': {
      const slots = all(value.slots, parseSlot);
      return slots ? { type: 'daily', slots } : null;
    }
    case 'alternateDay': {
      const slots = all(value.slots, parseSlot);
      const { startDate } = value;
      if (!slots || typeof startDate !== 'string' || !isValidDayKey(startDate)) return null;
      return { type: 'alternateDay', startDate, slots };
    }
    case 'tapering': {
      const slots = all(value.slots, parseSlot);
      const steps = all(value.steps, parseStep);
      return slots && steps ? { type: 'tapering', steps, slots } : null;
    }
    default:
      return null;
  }
}
