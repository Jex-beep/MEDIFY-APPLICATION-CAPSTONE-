import { periodOf } from '@/domain/dose-rules';

import type { DoseCardState, DoseTiming, DoseView, Medication, RegimenType } from '../types';

import {
  bool,
  date,
  isRow,
  mealFrom,
  nullableDate,
  nullableStr,
  oneOf,
  PERIODS,
  PRIORITIES,
  str,
  type Row,
} from './row-guards';

const CARD_STATES: readonly DoseCardState[] = [
  'notYetOpen',
  'due',
  'guardBlocked',
  'loggedRecently',
  'confirmed',
  'skipped',
  'notConfirmed',
  'confirmedLate',
];

const REGIMEN_TYPES = {
  daily: 'daily',
  alternate_day: 'alternateDay',
  tapering: 'tapering',
  interval: 'interval',
} as const;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function timingFor(row: Row, scheduledAt: Date): DoseTiming | undefined {
  if (row.schedule_kind === 'window') {
    const window = oneOf(row.window_name, PERIODS);
    return window ? { kind: 'window', window } : undefined;
  }
  if (row.schedule_kind !== 'clock') return undefined;
  return { kind: 'fixed', time: `${pad(scheduledAt.getHours())}:${pad(scheduledAt.getMinutes())}` };
}

/**
 * A dose row is always a scheduled dose (it-9 D8), so its regimen comes from `regimen_type`
 * alone: the medicine's as-needed flag may already be set for a change that starts tomorrow.
 */
function regimenTypeOf(row: Row): RegimenType | undefined {
  const raw = row.regimen_type;
  return typeof raw === 'string' && raw in REGIMEN_TYPES
    ? REGIMEN_TYPES[raw as keyof typeof REGIMEN_TYPES]
    : undefined;
}

function intervalOf(value: unknown): 4 | 6 | 8 | undefined {
  return value === 4 || value === 6 || value === 8 ? value : undefined;
}

function medicationFrom(row: Row): Medication | null {
  const id = str(row, 'medication_id');
  const accountId = str(row, 'owner_id');
  const name = str(row, 'medication_name');
  const dosage = str(row, 'dosage');
  const form = nullableStr(row, 'form');
  const priority = oneOf(row.priority, PRIORITIES);
  const mealRelation = mealFrom(row.meal_requirement);
  // Still required to be a boolean, so a malformed row is rejected.
  const flag = bool(row, 'is_as_needed');
  const stoppedAt = nullableDate(row, 'stopped_at');
  const regimenType = regimenTypeOf(row);
  if (!id || !accountId || !name || !dosage || form === undefined || !priority || !mealRelation) {
    return null;
  }
  if (flag === undefined || stoppedAt === undefined || !regimenType) return null;
  return {
    id,
    accountId,
    name,
    dosage,
    form: form ?? '',
    regimenType,
    priority,
    mealRelation,
    isAsNeeded: false,
    isActive: stoppedAt === null,
    intervalHours: intervalOf(row.interval_hours),
  };
}

interface OptionalTimes {
  loggedAt?: Date;
  guardEndsAt?: Date;
  lateDeadline?: Date;
  companionNotifiedAt?: Date;
  blockedByLoggedAt?: Date;
  lateOpensAt?: Date;
}

/** The optional dates, or null when any present one is not a valid date. */
function optionalTimes(row: Row, state: DoseCardState): OptionalTimes | null {
  const keys = [
    'confirmed_at',
    'skipped_at',
    'own_guard_until',
    'blocking_guard_until',
    'blocked_by_logged_at',
    'companion_notified_at',
    'late_opens_at',
  ] as const;
  const parsed = Object.fromEntries(keys.map((k) => [k, nullableDate(row, k)]));
  if (Object.values(parsed).some((v) => v === undefined)) return null;
  const at = (k: (typeof keys)[number]) => parsed[k] ?? undefined;
  const isBlocked = state === 'guardBlocked';
  const lateDeadline = state === 'notConfirmed' ? date(row, 'late_deadline') : undefined;
  return {
    loggedAt: at('confirmed_at') ?? at('skipped_at'),
    guardEndsAt: at('own_guard_until') ?? (isBlocked ? at('blocking_guard_until') : undefined),
    lateDeadline,
    companionNotifiedAt: at('companion_notified_at'),
    blockedByLoggedAt: isBlocked ? at('blocked_by_logged_at') : undefined,
    lateOpensAt: at('late_opens_at'),
  };
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/**
 * A v_day_doses row as a DoseView (plan D10). The state is the server's `card_state`; the
 * client decides nothing. Null when the row fails validation.
 */
export function doseViewFromRow(value: unknown): DoseView | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const scheduledAt = date(value, 'scheduled_for');
  const opensAt = date(value, 'opens_at');
  const graceEndsAt = date(value, 'grace_deadline');
  const lateDeadlineRaw = date(value, 'late_deadline');
  const state = oneOf(value.card_state, CARD_STATES);
  const medication = medicationFrom(value);
  if (!id || !scheduledAt || !opensAt || !graceEndsAt || !lateDeadlineRaw || !state || !medication) {
    return null;
  }
  const timing = timingFor(value, scheduledAt);
  const times = optionalTimes(value, state);
  if (!timing || !times) return null;
  return {
    id,
    medication,
    schedule: { id, medicationId: medication.id, timing },
    scheduledAt,
    period: timing.kind === 'window' ? timing.window : periodOf(scheduledAt),
    mealRelation: medication.mealRelation,
    state,
    opensAt,
    graceEndsAt,
    ...withoutUndefined(times),
    // Only an explicit true from the server allows "Your companion will be told" (D12).
    ...(value.companion_will_hear_late === true ? { companionWillHearLate: true } : {}),
  };
}
