import { graceEndsAt, scheduledAtFor } from '@/domain/dose-rules';
import { generateDay } from '@/domain/regimen';
import { addDays, toDayKey } from '@/lib/dates';

import type { DoseEvent, DoseEventStatus, Medicine } from '../types';

const MINUTE_MS = 60_000;

/** FNV-1a, 32 bit: a stable pseudo-random number for a dose. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h;
}

type Step = { status: DoseEventStatus; at: (scheduled: number, grace: number) => number };

/** What happened to a past dose, by n = hash % 100 (it-6 D5). An empty list: never recorded. */
function stepsFor(n: number): readonly Step[] {
  if (n < 78) return [{ status: 'confirmed', at: (s) => s + 4 * MINUTE_MS }];
  if (n < 85) {
    return [
      { status: 'notConfirmed', at: (_, g) => g },
      { status: 'confirmedLate', at: (_, g) => g + 30 * MINUTE_MS },
    ];
  }
  if (n < 90) return [{ status: 'skipped', at: (s) => s + 2 * MINUTE_MS }];
  if (n < 92) {
    return [
      { status: 'confirmed', at: (s) => s + 3 * MINUTE_MS },
      { status: 'withdrawn', at: (s) => s + 6 * MINUTE_MS },
    ];
  }
  return [];
}

/**
 * Deterministic dose events for the `days` days before `day`, over every generated schedule
 * of each medicine: mostly on time, some late, skipped, withdrawn (Undo) or never recorded.
 */
export function buildHistoryEvents(medicines: readonly Medicine[], day: Date, days = 28): DoseEvent[] {
  return Array.from({ length: days }, (_, i) => addDays(day, i - days)).flatMap((d) => {
    const dayKey = toDayKey(d);
    return medicines.flatMap((medicine) => {
      const generated = generateDay(medicine, d);
      if (!generated) return [];
      return generated.schedules.flatMap((schedule) => {
        const scheduled = scheduledAtFor(schedule, d);
        const grace = graceEndsAt(schedule, d, generated.medication.priority).getTime();
        return stepsFor(hash(`${schedule.id}${dayKey}`) % 100).map((step, k) => ({
          id: `hist-${schedule.id}@${dayKey}-${k}`,
          medicationId: medicine.id,
          scheduleId: schedule.id,
          scheduledFor: scheduled.toISOString(),
          status: step.status,
          recordedAt: new Date(step.at(scheduled.getTime(), grace)).toISOString(),
        }));
      });
    });
  });
}
