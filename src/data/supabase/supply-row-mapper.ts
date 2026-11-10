import { toSupplyState } from '@/domain/supply';

import type { SupplyItem } from '../supply-types';

import { bool, isRow, nullableDate, str, type Row } from './row-guards';

/**
 * A finite number from a number or a numeric string (PostgREST may send numeric as either).
 * null when null or absent; undefined when malformed.
 */
function num(row: Row, key: string): number | null | undefined {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** One v_supply row → SupplyItem, or null when anything is missing or malformed (it-5 D9). */
export function supplyItemFromRow(value: unknown): SupplyItem | null {
  if (!isRow(value)) return null;
  const medicationId = str(value, 'medication_id');
  const name = str(value, 'name');
  const dosage = str(value, 'dosage');
  const form = value.form === null || value.form === undefined ? '' : value.form;
  const isAsNeeded = bool(value, 'is_as_needed');
  const isTracked = bool(value, 'is_tracked');
  const isLow = bool(value, 'is_low');
  const isOut = bool(value, 'is_out');
  const remaining = num(value, 'remaining_units');
  const thresholdDays = num(value, 'refill_threshold_days');
  const dosesPerDay = num(value, 'doses_per_day');
  const daysLeft = num(value, 'days_remaining');
  const lastCountedAt = nullableDate(value, 'last_refill_at');
  if (
    !medicationId ||
    !name ||
    !dosage ||
    typeof form !== 'string' ||
    isAsNeeded === undefined ||
    isTracked === undefined ||
    isLow === undefined ||
    isOut === undefined ||
    typeof remaining !== 'number' ||
    remaining < 0 ||
    typeof thresholdDays !== 'number' ||
    dosesPerDay === undefined ||
    daysLeft === undefined ||
    lastCountedAt === undefined
  ) {
    return null;
  }
  return {
    medicationId,
    name,
    dosage,
    form,
    isAsNeeded,
    remaining: isTracked ? remaining : null,
    thresholdDays,
    dosesPerDay,
    daysLeft: isTracked ? daysLeft : null,
    state: toSupplyState({ isTracked, isOut, isAsNeeded, isLow }),
    lastCountedAt,
  };
}
