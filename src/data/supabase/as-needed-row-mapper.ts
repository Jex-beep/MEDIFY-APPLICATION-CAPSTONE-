import type { AsNeededDay, AsNeededIntake, AsNeededMedicine } from '../as-needed-types';

import { isUuid } from './gateway';
import { date, isRow, mealFrom, nullableDate, nullableStr, str, type Row } from './row-guards';

function intakeFrom(value: unknown, medicationId: string): AsNeededIntake | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const takenAt = date(value, 'taken_at');
  const undoUntil = date(value, 'undo_until');
  if (!id || !isUuid(id) || !takenAt || !undoUntil) return null;
  return { id, medicationId, takenAt, undoUntil };
}

function medicineFrom(value: unknown): AsNeededMedicine | null {
  if (!isRow(value)) return null;
  const medicationId = str(value, 'medication_id');
  const name = str(value, 'name');
  const dosage = str(value, 'dosage');
  const form = value.form === undefined ? null : nullableStr(value, 'form');
  const mealRelation = mealFrom(value.meal_requirement);
  const lastTakenAt = nullableDate(value, 'last_taken_at');
  if (!medicationId || !isUuid(medicationId) || !name || !dosage || form === undefined) return null;
  if (!mealRelation || lastTakenAt === undefined || !Array.isArray(value.intakes)) return null;
  const todayIntakes = value.intakes.map((intake) => intakeFrom(intake, medicationId));
  if (!todayIntakes.every((intake): intake is AsNeededIntake => intake !== null)) return null;
  return { medicationId, name, dosage, form: form ?? '', mealRelation, lastTakenAt, todayIntakes };
}

function windowMinutes(row: Row): number | null {
  const value = row.recent_minutes;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * The as_needed_today payload as an AsNeededDay (it-9 D5), or null when anything is missing or
 * malformed: one bad row fails the whole read, so Today never shows a partial list.
 */
export function asNeededDayFromPayload(value: unknown): AsNeededDay | null {
  if (!isRow(value) || !Array.isArray(value.medicines)) return null;
  const recentMinutes = windowMinutes(value);
  const medicines = value.medicines.map(medicineFrom);
  if (recentMinutes === null) return null;
  if (!medicines.every((medicine): medicine is AsNeededMedicine => medicine !== null)) return null;
  return { medicines, recentMinutes };
}

/** The record_as_needed_dose result as an intake, or null when it cannot be read. */
export function intakeFromResult(value: unknown): AsNeededIntake | null {
  if (!isRow(value)) return null;
  const medicationId = str(value, 'medication_id');
  return medicationId && isUuid(medicationId) ? intakeFrom(value, medicationId) : null;
}

/** Whether an as_needed_intakes row { id, withdrawn_at } shows a withdrawn intake. */
export function isWithdrawnIntake(value: unknown): boolean {
  return isRow(value) && date(value, 'withdrawn_at') !== undefined;
}
