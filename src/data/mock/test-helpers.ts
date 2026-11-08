// Test-only builders (excluded from coverage). Times are on 16 September 2026, local.
import type {
  Medicine,
  PeriodOfDay,
  Priority,
  Regimen,
  RegimenVersion,
  TimingSlot,
} from '../types';

import type { ScenarioClock } from './mock-clock';

export const DAY = new Date(2026, 8, 16);
export const KEY = '2026-09-16';

/** 16 Sep 2026 at h:m, or `dayOffset` days later. */
export function at(h: number, m = 0, dayOffset = 0): Date {
  return new Date(2026, 8, 16 + dayOffset, h, m);
}

export function fixed(id: string, time: string): TimingSlot {
  return { id, timing: { kind: 'fixed', time } };
}

export function windowSlot(id: string, period: PeriodOfDay): TimingSlot {
  return { id, timing: { kind: 'window', window: period } };
}

export function version(
  id: string,
  regimen: Regimen,
  effectiveFrom: Date = at(0, 0, -30),
  priority: Priority = 'high',
): RegimenVersion {
  return { id, effectiveFrom: effectiveFrom.toISOString(), priority, regimen };
}

interface MedicineSpec {
  id?: string;
  name?: string;
  dosage?: string;
  regimen?: Regimen;
  priority?: Priority;
  effectiveFrom?: Date;
  stoppedAt?: Date | null;
  versions?: RegimenVersion[];
}

export function medicine(spec: MedicineSpec = {}): Medicine {
  const id = spec.id ?? 'm1';
  const regimen = spec.regimen ?? { type: 'daily', slots: [fixed(`${id}-a`, '08:00')] };
  return {
    id,
    accountId: 'acc',
    name: spec.name ?? 'Metformin',
    dosage: spec.dosage ?? '500 mg',
    form: 'tablet',
    mealRelation: 'none',
    createdAt: at(0, 0, -30).toISOString(),
    stoppedAt: spec.stoppedAt ? spec.stoppedAt.toISOString() : null,
    versions: spec.versions ?? [
      version(`${id}-v1`, regimen, spec.effectiveFrom, spec.priority ?? 'high'),
    ],
  };
}

export function fakeClock(start: Date = at(0)): ScenarioClock & { set(d: Date): void } {
  let current = start;
  return {
    now: () => current,
    reset: (d: Date) => {
      current = d;
    },
    set: (d: Date) => {
      current = d;
    },
  };
}
