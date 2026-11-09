// Test-only fixtures for the Supabase data layer (excluded from coverage).
import type { DoseGateway, GatewayResult, MedicineGateway } from './gateway';
import type { Hub } from './realtime-hub';

export const DOSE_ID = '0b6c3c2e-1111-4a8e-9a54-6a1f7a0e0001';
export const MED_ID = '0b6c3c2e-2222-4a8e-9a54-6a1f7a0e0002';
export const OWNER_ID = '0b6c3c2e-3333-4a8e-9a54-6a1f7a0e0003';

/** 16 Sep 2026 h:m local, as an ISO string. */
export function iso(h: number, m = 0, dayOffset = 0): string {
  return new Date(2026, 8, 16 + dayOffset, h, m).toISOString();
}

/** A v_day_doses row: a due Metformin 08:00 clock dose. */
export function doseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: DOSE_ID,
    owner_id: OWNER_ID,
    medication_id: MED_ID,
    scheduled_for: iso(8),
    window_ends_at: null,
    schedule_kind: 'clock',
    window_name: null,
    status: 'pending',
    confirmed_at: null,
    skipped_at: null,
    confirmed_late: false,
    withdrawn_at: null,
    medication_name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    meal_requirement: 'before_meal',
    priority: 'high',
    regimen_type: 'daily',
    is_as_needed: false,
    interval_hours: null,
    stopped_at: null,
    opens_at: iso(7),
    grace_deadline: iso(8, 15),
    late_deadline: iso(0, 0, 1),
    own_guard_until: null,
    blocked_by_logged_at: null,
    blocking_guard_until: null,
    companion_notified_at: null,
    card_state: 'due',
    late_opens_at: null,
    ...overrides,
  };
}

/** A medications row with embedded children, as the list select returns it. */
export function medicineRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: MED_ID,
    owner_id: OWNER_ID,
    name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    meal_requirement: 'before_meal',
    priority: 'high',
    regimen_type: 'daily',
    is_as_needed: false,
    interval_hours: null,
    interval_anchor_time: null,
    starts_on: '2026-09-01',
    created_at: iso(9, 0, -15),
    stopped_at: null,
    schedule_entries: [{ id: 'e1', kind: 'clock', clock_time: '08:00:00', window_name: null }],
    regimen_steps: [],
    medication_regimen_versions: [
      {
        id: 'v1',
        effective_from: iso(9, 0, -15),
        priority: 'high',
        regimen: { type: 'daily', slots: [{ id: 'e1', timing: { kind: 'fixed', time: '08:00' } }] },
      },
    ],
    ...overrides,
  };
}

export const ok = (data: unknown): GatewayResult => ({ data });
export const dbError = (code: string, details?: string, hint?: string): GatewayResult => ({
  error: { kind: 'db', code, message: code, details, hint },
});
export const networkError: GatewayResult = { error: { kind: 'network' } };

export function fakeDoseGateway(overrides: Partial<DoseGateway> = {}): jest.Mocked<DoseGateway> {
  return {
    fetchDay: jest.fn(async () => ok([doseRow()])),
    fetchDose: jest.fn(async () => ok(doseRow({ card_state: 'loggedRecently', status: 'confirmed', confirmed_at: iso(8, 3), own_guard_until: iso(10, 3) }))),
    confirm: jest.fn(async () => ok({})),
    skip: jest.fn(async () => ok({})),
    withdraw: jest.fn(async () => ok({})),
    topUp: jest.fn(async () => ok(0)),
    fetchProfile: jest.fn(async () => ok({ id: OWNER_ID, display_name: 'Rosa' })),
    ...overrides,
  } as jest.Mocked<DoseGateway>;
}

export function fakeMedicineGateway(overrides: Partial<MedicineGateway> = {}): jest.Mocked<MedicineGateway> {
  return {
    listMedicines: jest.fn(async () => ok([medicineRow()])),
    getMedicine: jest.fn(async () => ok(medicineRow())),
    saveMedicine: jest.fn(async () =>
      ok({ medication_id: MED_ID, changes_start_tomorrow: false, next_dose_at: iso(20) }),
    ),
    previewChange: jest.fn(async () => ok({ changes_start_tomorrow: true })),
    stop: jest.fn(async () => ok({})),
    start: jest.fn(async () => ok({})),
    ...overrides,
  } as jest.Mocked<MedicineGateway>;
}

export function fakeHub(): Hub & { emit: jest.Mock } {
  return { start: jest.fn(), stop: jest.fn(), listen: jest.fn(() => () => {}), emit: jest.fn() };
}
