import type { AsNeededGateway } from './as-needed-gateway';
import { iso, MED_ID, ok } from './test-helpers';

export const INTAKE_ID = '0b6c3c2e-5555-4a8e-9a54-6a1f7a0e0005';
export const REQUEST_ID = '0b6c3c2e-6666-4a8e-9a54-6a1f7a0e0006';

/** One medicine of the as_needed_today payload: Paracetamol, taken today at 7:40 am. */
export function asNeededMedicineRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    medication_id: MED_ID,
    name: 'Paracetamol',
    dosage: '500 mg',
    form: 'tablet',
    meal_requirement: 'none',
    last_taken_at: iso(7, 40),
    intakes: [{ id: INTAKE_ID, taken_at: iso(7, 40), undo_until: iso(9, 40) }],
    ...overrides,
  };
}

export function asNeededPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { recent_minutes: 60, medicines: [asNeededMedicineRow()], ...overrides };
}

export function recordResultRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REQUEST_ID,
    medication_id: MED_ID,
    taken_at: iso(14, 5),
    undo_until: iso(16, 5),
    replayed: false,
    ...overrides,
  };
}

export function fakeAsNeededGateway(overrides: Partial<AsNeededGateway> = {}): jest.Mocked<AsNeededGateway> {
  return {
    fetchToday: jest.fn(async () => ok(asNeededPayload())),
    record: jest.fn(async () => ok(recordResultRow())),
    withdraw: jest.fn(async () => ok({ id: INTAKE_ID, withdrawn_at: iso(14, 6) })),
    fetchIntake: jest.fn(async () => ok({ id: INTAKE_ID, withdrawn_at: null })),
    ...overrides,
  } as jest.Mocked<AsNeededGateway>;
}
