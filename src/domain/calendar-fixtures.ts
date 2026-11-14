// Test-only medicine builders for the calendar tests (excluded from coverage like test-helpers).
import type { Medicine, Regimen, RegimenVersion, TimingSlot } from '@/data/types';

export const TZ = 'Asia/Manila';
/** 12 Nov 2026, 09:30 in Manila. */
export const NOW = new Date('2026-11-12T01:30:00Z');

export const fixed = (id: string, time: string, extra: Partial<TimingSlot> = {}): TimingSlot => ({
  id,
  timing: { kind: 'fixed', time },
  ...extra,
});

export const windowSlot = (id: string, window: 'morning' | 'afternoon' | 'evening'): TimingSlot => ({
  id,
  timing: { kind: 'window', window },
});

export const version = (id: string, effectiveFrom: string, regimen: Regimen): RegimenVersion => ({
  id,
  effectiveFrom,
  priority: 'medium',
  regimen,
});

export function medicine(id: string, versions: RegimenVersion[], over: Partial<Medicine> = {}): Medicine {
  return {
    id,
    accountId: 'profile-rosa',
    name: `Med ${id}`,
    dosage: '10 mg',
    form: 'tablet',
    mealRelation: 'none',
    createdAt: '2026-10-01T00:00:00Z',
    stoppedAt: null,
    versions,
    ...over,
  };
}

const PAST = '2026-10-01T00:00:00Z';

/** One medicine of every regimen type with dose times, all versions in the past. */
export function everyRegimen(): Medicine[] {
  return [
    medicine('daily', [version('v1', PAST, { type: 'daily', slots: [fixed('s1', '08:00'), fixed('s2', '21:00')] })], {
      name: 'Metformin',
      dosage: '500 mg',
    }),
    medicine('window', [version('v1', PAST, { type: 'daily', slots: [windowSlot('w1', 'morning'), windowSlot('w2', 'evening')] })]),
    medicine('alt', [version('v1', PAST, { type: 'alternateDay', startDate: '2026-11-11', slots: [fixed('a1', '07:30')] })]),
    medicine('int', [version('v1', PAST, { type: 'interval', intervalHours: 8, firstDoseTime: '06:15' })]),
    medicine('taper', [
      version('v1', PAST, {
        type: 'tapering',
        slots: [fixed('t1', '09:00')],
        steps: [
          { id: 'st1', dosage: '20 mg', startDate: '2026-11-01', endDate: '2026-11-16' },
          { id: 'st2', dosage: '10 mg', startDate: '2026-11-17', endDate: '2026-11-24' },
          { id: 'st3', dosage: '5 mg', startDate: '2026-11-25', endDate: '2026-11-28' },
        ],
      }),
    ]),
  ];
}
