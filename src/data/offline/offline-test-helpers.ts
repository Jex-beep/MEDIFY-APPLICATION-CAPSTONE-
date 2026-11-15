import type { QueuedAction } from './offline-types';
import type { RawRow } from './offline-rows';

/** 08:00 local on a fixed day, as epoch ms. */
export const T0 = new Date(2026, 10, 15, 8, 0, 0).getTime();
export const MIN = 60_000;
export const OWNER = '11111111-1111-4111-8111-111111111111';
export const MED = '22222222-2222-4222-8222-222222222222';

export const at = (minutes: number): string => new Date(T0 + minutes * MIN).toISOString();

/** A v_day_doses row due at T0 + `minutes` (medium priority: grace 30, opens 60 before). */
export function rawRow(id: string, minutes = 0, extra: Partial<Record<string, unknown>> = {}): RawRow {
  return {
    id,
    owner_id: OWNER,
    medication_id: MED,
    scheduled_for: at(minutes),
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
    meal_requirement: 'after_meal',
    priority: 'medium',
    regimen_type: 'daily',
    is_as_needed: false,
    interval_hours: null,
    stopped_at: null,
    opens_at: at(minutes - 60),
    grace_deadline: at(minutes + 30),
    late_deadline: at(minutes + 12 * 60),
    own_guard_until: null,
    blocked_by_logged_at: null,
    blocking_guard_until: null,
    companion_notified_at: null,
    card_state: 'notYetOpen',
    late_opens_at: null,
    companion_will_hear_late: false,
    ...extra,
  };
}

export function queued(doseId: string, minutes: number, extra: Partial<QueuedAction> = {}): QueuedAction {
  return {
    requestId: `33333333-3333-4333-8333-${doseId.slice(-12).padStart(12, '0')}`,
    ownerId: OWNER,
    doseId,
    action: 'confirm',
    actedAt: at(minutes),
    label: 'Metformin 500 mg, 8:00 am',
    attempts: 0,
    lastAttemptAt: null,
    ...extra,
  };
}
