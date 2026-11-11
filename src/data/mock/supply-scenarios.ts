import type { Medicine } from '../types';

import { EMPTY_SUPPLY, type SupplyStoreData } from './mock-supply-store';
import type { ScenarioName } from './scenarios';

interface Fixture {
  count: number;
  thresholdDays?: number;
}

/**
 * Supply fixtures by medicine name (it-5 D9), the same in every scenario except `empty`:
 * Metformin 4 (low at 2 a day), Amlodipine 42 (warn 5 days before), Paracetamol 20 (as
 * needed). Every other medicine is not counted yet.
 */
const BY_NAME: Readonly<Record<string, Fixture>> = {
  Metformin: { count: 4 },
  Amlodipine: { count: 42, thresholdDays: 5 },
  Paracetamol: { count: 20 },
};

/** Fixtures were counted the day before the scenario day. */
const COUNTED_DAYS_BEFORE = 1;

export function buildSupplyScenario(
  name: ScenarioName,
  medicines: readonly Medicine[],
  day: Date = new Date(),
): SupplyStoreData {
  if (name === 'empty' || name === 'admin') return EMPTY_SUPPLY;
  const countedAt = new Date(day.getTime() - COUNTED_DAYS_BEFORE * 86_400_000);
  return medicines.reduce<SupplyStoreData>((acc, med) => {
    const fixture = BY_NAME[med.name];
    if (!fixture) return acc;
    return {
      ledgers: { ...acc.ledgers, [med.id]: { remaining: fixture.count, tracked: true, takenByDose: {} } },
      countedAt: { ...acc.countedAt, [med.id]: countedAt },
      thresholds: fixture.thresholdDays
        ? { ...acc.thresholds, [med.id]: fixture.thresholdDays }
        : acc.thresholds,
    };
  }, EMPTY_SUPPLY);
}
