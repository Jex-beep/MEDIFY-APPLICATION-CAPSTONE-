// Test-only builders for reminders (excluded from coverage).
import type { DoseCardState, DoseView } from '@/data/types';

export const OWNER = '0b6c3c2e-3333-4a8e-9a54-6a1f7a0e0003';
export const OTHER_OWNER = '0b6c3c2e-3333-4a8e-9a54-6a1f7a0e0099';

/** 16 Sep 2026 h:m, local. */
export function at(h: number, m = 0, dayOffset = 0): Date {
  return new Date(2026, 8, 16 + dayOffset, h, m);
}

/** A dose id that is a valid uuid: `doseId(1)` ends in ...0001. */
export function doseId(n: number): string {
  return `0b6c3c2e-1111-4a8e-9a54-6a1f7a0e${String(n).padStart(4, '0')}`;
}

export interface DoseSpec {
  n?: number;
  state?: DoseCardState;
  scheduledAt?: Date;
  window?: 'morning' | 'afternoon' | 'evening';
  name?: string;
  dosage?: string;
  form?: string;
  meal?: DoseView['mealRelation'];
  owner?: string;
  isActive?: boolean;
  isAsNeeded?: boolean;
  guardEndsAt?: Date;
  graceEndsAt?: Date;
  lateDeadline?: Date;
  lateOpensAt?: Date;
  loggedAt?: Date;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Metformin 500 mg tablet at 8:00 pm, not yet open, unless the spec says otherwise. */
export function dose(spec: DoseSpec = {}): DoseView {
  const id = doseId(spec.n ?? 1);
  const scheduledAt = spec.scheduledAt ?? at(20);
  const meal = spec.meal ?? 'afterMeal';
  const medicationId = `med-${spec.name ?? 'Metformin'}`;
  return {
    id,
    medication: {
      id: medicationId,
      accountId: spec.owner ?? OWNER,
      name: spec.name ?? 'Metformin',
      dosage: spec.dosage ?? '500 mg',
      form: spec.form ?? 'tablet',
      regimenType: 'daily',
      priority: 'high',
      mealRelation: meal,
      isAsNeeded: spec.isAsNeeded ?? false,
      isActive: spec.isActive ?? true,
    },
    schedule: {
      id,
      medicationId,
      timing: spec.window
        ? { kind: 'window', window: spec.window }
        : { kind: 'fixed', time: `${pad(scheduledAt.getHours())}:${pad(scheduledAt.getMinutes())}` },
    },
    scheduledAt,
    period: spec.window ?? 'evening',
    mealRelation: meal,
    state: spec.state ?? 'notYetOpen',
    opensAt: new Date(scheduledAt.getTime() - (spec.window ? 0 : 60 * 60_000)),
    graceEndsAt: spec.graceEndsAt ?? new Date(scheduledAt.getTime() + 15 * 60_000),
    ...(spec.guardEndsAt ? { guardEndsAt: spec.guardEndsAt } : {}),
    ...(spec.lateDeadline ? { lateDeadline: spec.lateDeadline } : {}),
    ...(spec.lateOpensAt ? { lateOpensAt: spec.lateOpensAt } : {}),
    ...(spec.loggedAt ? { loggedAt: spec.loggedAt } : {}),
  };
}
