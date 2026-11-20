// Test-only fixtures for the Supabase data layer (excluded from coverage).
import type { CompanionGateway } from './companion-gateway';
import type { DoseGateway, GatewayResult, MedicineGateway } from './gateway';
import type { Hub } from './realtime-hub';
import type { RecordGateway } from './record-gateway';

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
    recordSync: jest.fn(async () => ok(null)),
    recordAction: jest.fn(async () => ok({ replayed: false })),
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
  return { start: jest.fn(), refreshAuth: jest.fn(), stop: jest.fn(), listen: jest.fn(() => () => {}), emit: jest.fn() };
}

export const PAIRING_ID = '0b6c3c2e-4444-4a8e-9a54-6a1f7a0e0004';

/** A my_pairings() row: the caller looks out for Elena. */
export function pairingRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: PAIRING_ID,
    role: 'companion',
    status: 'active',
    counterpart_name: 'Elena',
    invited_phone: null,
    invited_at: iso(9, 0, -30),
    responded_at: iso(10, 0, -30),
    paused_at: null,
    active_since: iso(10, 0, -30),
    is_counterpart_active: true,
    ...overrides,
  };
}

/** A companion_day_doses() item. */
export function companionDoseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: DOSE_ID,
    medication_id: MED_ID,
    medication_name: 'Metformin',
    dosage: '500 mg',
    scheduled_for: iso(8),
    window_ends_at: null,
    schedule_kind: 'clock',
    window_name: null,
    card_state: 'confirmed',
    opens_at: iso(7),
    confirmed_at: iso(8, 4),
    skipped_at: null,
    confirmed_late: false,
    ...overrides,
  };
}

export function companionMedicineRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: MED_ID,
    name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    meal_requirement: 'none',
    priority: 'high',
    is_as_needed: false,
    regimen: { type: 'daily', slots: [{ id: 'e1', timing: { kind: 'fixed', time: '08:00' } }] },
    ...overrides,
  };
}

export function fakeCompanionGateway(overrides: Partial<CompanionGateway> = {}): jest.Mocked<CompanionGateway> {
  return {
    myPairings: jest.fn(async () => ok([pairingRow()])),
    invite: jest.fn(async () => ok({ id: PAIRING_ID, invited_phone: '+639170000011', invited_at: iso(9) })),
    accept: jest.fn(async () => ok({})),
    decline: jest.fn(async () => ok({})),
    setStatus: jest.fn(async () => ok({})),
    leave: jest.fn(async () => ok({})),
    medicines: jest.fn(async () => ok([companionMedicineRow()])),
    day: jest.fn(async () => ok([companionDoseRow()])),
    listNotices: jest.fn(async () => ok([])),
    markNoticesRead: jest.fn(async () => ok(1)),
    ...overrides,
  } as jest.Mocked<CompanionGateway>;
}

/** A v_supply row (it-5): Metformin, 4 left at 2 a day, low. */
export function supplyRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    medication_id: MED_ID,
    owner_id: OWNER_ID,
    name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    is_as_needed: false,
    stopped_at: null,
    remaining_units: 4,
    refill_threshold_days: 3,
    last_refill_at: '2026-11-10T01:00:00Z',
    is_tracked: true,
    doses_per_day: 2,
    days_remaining: 2,
    is_low: true,
    is_out: false,
    ...overrides,
  };
}

// ---- Record (it-6) ----

export function recordContextRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    display_name: 'Rosa',
    timezone: 'Asia/Manila',
    local_today: '2026-09-21',
    earliest_day: '2026-08-01',
    medicines: [{ id: MED_ID, name: 'Metformin', dosage: '500 mg', is_stopped: false }],
    ...overrides,
  };
}

export function recordSummaryRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    from: '2026-09-14',
    to: '2026-09-20',
    timezone: 'Asia/Manila',
    generated_local: '2026-09-21T08:15',
    totals: { on_time: 13, late: 1, skipped: 0, not_confirmed: 1 },
    by_medicine: [
      { medication_id: MED_ID, name: 'Metformin', dosage: '500 mg', on_time: 13, late: 1, skipped: 0, not_confirmed: 1 },
    ],
    cells: [{ day: '2026-09-17', period: 'evening', on_time: 0, late: 0, skipped: 0, not_confirmed: 1 }],
    ...overrides,
  };
}

/** A record_history row: Metformin 8:00 pm on 19 Sep, confirmed at 8:03 pm. */
export function recordHistoryRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: DOSE_ID,
    medication_id: MED_ID,
    medication_name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    scheduled_for: '2026-09-19T12:00:00+00:00',
    local_day: '2026-09-19',
    local_time: '20:00',
    period: 'evening',
    schedule_kind: 'clock',
    window_name: null,
    outcome: 'on_time',
    confirmed_local_day: '2026-09-19',
    confirmed_local_time: '20:03',
    skipped_local_time: null,
    withdrawn_local_time: null,
    ...overrides,
  };
}

/** my_missed_report() for Rosa's week of 14 to 20 September 2026, unread. */
export function missedReportRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    week_start: '2026-09-14',
    week_end: '2026-09-20',
    compiled_count: 3,
    missed_count: 3,
    read_at: null,
    ...overrides,
  };
}

export function fakeRecordGateway(overrides: Partial<RecordGateway> = {}): jest.Mocked<RecordGateway> {
  return {
    context: jest.fn(async () => ok(recordContextRow())),
    summary: jest.fn(async () => ok(recordSummaryRow())),
    history: jest.fn(async () => ok({ total: 1, rows: [recordHistoryRow()] })),
    trend: jest.fn(async () =>
      ok([{ medication_id: MED_ID, name: 'Metformin', points: [{ start: '2026-09-01', on_time: 3, late: 0, skipped: 0, not_confirmed: 1 }] }]),
    ),
    missedReport: jest.fn(async () => ok(missedReportRow())),
    markMissedReportRead: jest.fn(async () => ok({ marked: true })),
    ...overrides,
  } as jest.Mocked<RecordGateway>;
}
