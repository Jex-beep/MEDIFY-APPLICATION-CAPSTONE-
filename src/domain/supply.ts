import type { Regimen } from '@/data/types';
import type { SupplyItem, SupplyState } from '@/data/supply-types';

/**
 * Supply rules (it-5 D1, D2). These mirror `supply_doses_per_day`, `supply_status` and the
 * inventory triggers in the database; the two test tables use the same cases.
 */

export const MAX_SUPPLY_COUNT = 9999;
export const MIN_THRESHOLD_DAYS = 1;
export const MAX_THRESHOLD_DAYS = 14;

/** Scheduled doses per day, or null when there is no estimate (stopped, as needed, no times). */
export function dosesPerDay(regimen: Regimen, isStopped = false): number | null {
  if (isStopped) return null;
  const perDay = (() => {
    switch (regimen.type) {
      case 'asNeeded':
        return 0;
      case 'interval':
        return 24 / regimen.intervalHours;
      case 'alternateDay':
        return regimen.slots.length / 2;
      default:
        return regimen.slots.length;
    }
  })();
  return perDay > 0 ? perDay : null;
}

export interface SupplyStatus {
  daysRemaining: number | null;
  isLow: boolean;
  isOut: boolean;
}

/** "Low" includes exactly N days left. Untracked is never low or out; no estimate is never low. */
export function supplyStatus(
  perDay: number | null,
  remaining: number,
  thresholdDays: number,
  isTracked: boolean,
): SupplyStatus {
  return {
    daysRemaining: perDay === null ? null : Math.round((remaining / perDay) * 10) / 10,
    isLow: isTracked && perDay !== null && remaining <= perDay * thresholdDays,
    isOut: isTracked && remaining === 0,
  };
}

/** The card state (D9 table). */
export function toSupplyState(input: {
  isTracked: boolean;
  isOut: boolean;
  isAsNeeded: boolean;
  isLow: boolean;
}): SupplyState {
  if (!input.isTracked) return 'notCounted';
  if (input.isOut) return 'out';
  if (input.isAsNeeded) return 'asNeeded';
  if (input.isLow) return 'low';
  return 'ok';
}

const STATE_ORDER: Readonly<Record<SupplyState, number>> = {
  out: 0,
  low: 1,
  ok: 2,
  asNeeded: 3,
  notCounted: 4,
};

/** Out, low, ok, as needed, not counted; each group by name. Returns a new array. */
export function sortSupply(items: readonly SupplyItem[]): SupplyItem[] {
  return [...items].sort(
    (a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name),
  );
}

/** One medicine's count and what each confirmed dose actually took (D2). */
export interface SupplyLedger {
  remaining: number;
  tracked: boolean;
  takenByDose: Readonly<Record<string, number>>;
}

export const EMPTY_LEDGER: SupplyLedger = { remaining: 0, tracked: false, takenByDose: {} };

/** A confirm takes one, or nothing at 0. Only the real change is remembered. */
export function consume(ledger: SupplyLedger, doseId: string): SupplyLedger {
  if (ledger.remaining <= 0) return ledger;
  return {
    ...ledger,
    remaining: ledger.remaining - 1,
    takenByDose: { ...ledger.takenByDose, [doseId]: (ledger.takenByDose[doseId] ?? 0) + 1 },
  };
}

/** Undo gives back exactly what this dose took (0 or 1). */
export function restore(ledger: SupplyLedger, doseId: string): SupplyLedger {
  const taken = ledger.takenByDose[doseId] ?? 0;
  if (taken <= 0) return ledger;
  return {
    ...ledger,
    remaining: ledger.remaining + taken,
    takenByDose: { ...ledger.takenByDose, [doseId]: 0 },
  };
}

/** A new absolute count; starts tracking on the first one. */
export function recount(ledger: SupplyLedger, count: number): SupplyLedger {
  return { ...ledger, remaining: count, tracked: true };
}

export const SUPPLY_COUNT_MESSAGES = {
  empty: 'Enter how many you have now.',
  notWhole: 'Enter a whole number, like 60.',
  tooMany: 'Enter a number up to 9999.',
} as const;

/** The count field: digits only, 0 to 9999. */
export function validateSupplyCount(text: string): { count: number } | { error: string } {
  const trimmed = text.trim();
  if (trimmed === '') return { error: SUPPLY_COUNT_MESSAGES.empty };
  if (!/^\d+$/.test(trimmed)) return { error: SUPPLY_COUNT_MESSAGES.notWhole };
  const count = Number(trimmed);
  if (count > MAX_SUPPLY_COUNT) return { error: SUPPLY_COUNT_MESSAGES.tooMany };
  return { count };
}

export function isValidCount(count: number): boolean {
  return Number.isInteger(count) && count >= 0 && count <= MAX_SUPPLY_COUNT;
}

export function isValidThreshold(days: number): boolean {
  return Number.isInteger(days) && days >= MIN_THRESHOLD_DAYS && days <= MAX_THRESHOLD_DAYS;
}
