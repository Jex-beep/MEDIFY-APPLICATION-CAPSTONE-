import type { CompanionDose, CompanionDoseState, CompanionMedicine } from '../companion-types';

import { timingFor } from './dose-row-mapper';
import { parseRegimen } from './parse-regimen';
import { date, isRow, nullableDate, nullableStr, oneOf, PRIORITIES, str } from './row-guards';

/** A companion_medicines() item, or null when it fails validation. */
export function companionMedicineFromRow(value: unknown): CompanionMedicine | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const name = str(value, 'name');
  const dosage = str(value, 'dosage');
  const form = nullableStr(value, 'form');
  const priority = oneOf(value.priority, PRIORITIES);
  const regimen = parseRegimen(value.regimen);
  if (!id || !name || !dosage || form === undefined || !priority || !regimen) return null;
  return { id, name, dosage, form: form ?? '', priority, regimen };
}

/** v_day_doses.card_state as the companion sees it, and which time goes with it. */
const STATES: Readonly<Record<string, { state: CompanionDoseState; at: string | null }>> = {
  confirmed: { state: 'taken', at: 'confirmed_at' },
  loggedRecently: { state: 'taken', at: 'confirmed_at' },
  confirmedLate: { state: 'takenLate', at: 'confirmed_at' },
  skipped: { state: 'skipped', at: 'skipped_at' },
  notConfirmed: { state: 'notConfirmed', at: null },
  notYetOpen: { state: 'notYetOpen', at: 'opens_at' },
  due: { state: 'due', at: null },
  guardBlocked: { state: 'due', at: null },
};

/** A companion_day_doses() item, or null when it fails validation. */
export function companionDoseFromRow(value: unknown): CompanionDose | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const medicationName = str(value, 'medication_name');
  const dosage = str(value, 'dosage');
  const scheduledAt = date(value, 'scheduled_for');
  const mapped = typeof value.card_state === 'string' ? STATES[value.card_state] : undefined;
  if (!id || !medicationName || !dosage || !scheduledAt || !mapped) return null;
  const timing = timingFor(value, scheduledAt);
  const at = mapped.at ? nullableDate(value, mapped.at) : null;
  if (!timing || at === undefined) return null;
  return { id, medicationName, dosage, scheduledAt, timing, state: mapped.state, at };
}
