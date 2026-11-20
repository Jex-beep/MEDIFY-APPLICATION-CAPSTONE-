import type { Medicine } from '@/data/types';

import { sortMedicines } from './medicine-sort';

function medicine(id: string, name: string, stoppedAt: string | null = null): Medicine {
  return {
    id,
    accountId: 'rosa',
    name,
    dosage: '10 mg',
    form: 'tablet',
    mealRelation: 'none',
    createdAt: '2026-01-01T00:00:00Z',
    stoppedAt,
    versions: [],
  };
}

describe('sortMedicines (it-2 D6)', () => {
  it('lists active medicines by name, ignoring case, then stopped medicines by name', () => {
    const list = [
      medicine('1', 'metformin'),
      medicine('2', 'Zinc', '2026-02-01T00:00:00Z'),
      medicine('3', 'Amlodipine'),
      medicine('4', 'Aspirin', '2026-02-01T00:00:00Z'),
    ];
    expect(sortMedicines(list).map((m) => m.id)).toEqual(['3', '1', '4', '2']);
  });

  it('keeps medicines with the same name in their original order, and returns a new array', () => {
    const list = [medicine('a', 'Metformin'), medicine('b', 'METFORMIN')];
    const sorted = sortMedicines(list);
    expect(sorted.map((m) => m.id)).toEqual(['a', 'b']);
    expect(sorted).not.toBe(list);
  });
});
