// Test-only fixtures for the Supply component tests.
import type { SupplyItem } from '@/data/supply-types';

export const MED_ID = '0b6c3c2e-2222-4a8e-9a54-6a1f7a0e0002';

export function supplyItem(overrides: Partial<SupplyItem> = {}): SupplyItem {
  return {
    medicationId: MED_ID,
    name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    isAsNeeded: false,
    remaining: 4,
    thresholdDays: 3,
    dosesPerDay: 2,
    daysLeft: 2,
    state: 'low',
    lastCountedAt: null,
    ...overrides,
  };
}
