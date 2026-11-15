import type { AsNeededDay, AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';

import type { UseAsNeededResult } from './use-as-needed';

const HOUR_MS = 3_600_000;

/** 13 Nov 2026 at h:m, local time. */
export const at = (h: number, m = 0, day = 13) => new Date(2026, 10, day, h, m);

export const intake = (id: string, takenAt: Date): AsNeededIntake => ({
  id,
  medicationId: 'para',
  takenAt,
  undoUntil: new Date(takenAt.getTime() + 2 * HOUR_MS),
});

export const paracetamol = (overrides: Partial<AsNeededMedicine> = {}): AsNeededMedicine => {
  const todayIntakes = overrides.todayIntakes ?? [intake('i1', at(7, 40))];
  return {
    medicationId: 'para',
    name: 'Paracetamol',
    dosage: '500 mg',
    form: 'Tablet',
    mealRelation: 'none',
    lastTakenAt: todayIntakes[0]?.takenAt ?? null,
    todayIntakes,
    ...overrides,
  };
};

export const asNeededDay = (medicines: AsNeededMedicine[] = [paracetamol()]): AsNeededDay => ({
  medicines,
  recentMinutes: 60,
});

/** A useAsNeeded result for component tests. */
export function fakeAsNeeded(overrides: Partial<UseAsNeededResult> = {}): UseAsNeededResult {
  return {
    status: 'ready',
    day: asNeededDay(),
    now: at(14),
    errorMessage: null,
    isNetworkError: false,
    pendingId: null,
    record: jest.fn(async () => ({ ok: true as const, data: intake('r1', at(14)) })),
    withdraw: jest.fn(async () => ({ ok: true as const, data: null })),
    retry: jest.fn(),
    ...overrides,
  };
}
