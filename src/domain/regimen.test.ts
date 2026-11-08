import type { Medicine } from '@/data/types';
import {
  at,
  DAY,
  fixed,
  medicine,
  version,
  windowSlot,
} from '@/data/mock/test-helpers';

import {
  doseReferenceTime,
  filterDosesForDay,
  generateDay,
  intervalTimes,
  isAlternateDayOn,
  nextDoseAt,
  taperStepOn,
  versionForDay,
} from './regimen';

function shownTimes(med: Medicine, day: Date = DAY, events: readonly string[] = []): string[] {
  const generated = generateDay(med, day);
  if (!generated) return [];
  const candidates = generated.schedules.map((schedule) => ({
    schedule,
    hasEvent: events.includes(schedule.id),
  }));
  return filterDosesForDay(med, generated, day, candidates).map((d) =>
    d.schedule.timing.kind === 'fixed' ? d.schedule.timing.time : d.schedule.timing.window,
  );
}

const taper = {
  type: 'tapering' as const,
  steps: [
    { id: 's1', dosage: '40 mg', startDate: '2026-09-10', endDate: '2026-09-16' },
    { id: 's2', dosage: '20 mg', startDate: '2026-09-17', endDate: '2026-09-23' },
  ],
  slots: [fixed('t1', '08:00')],
};

describe('regimen generation', () => {
  it('gives every daily slot every day', () => {
    const med = medicine({ regimen: { type: 'daily', slots: [fixed('a', '08:00'), fixed('b', '21:00')] } });
    expect(shownTimes(med)).toEqual(['08:00', '21:00']);
    expect(shownTimes(med, at(0, 0, 5))).toEqual(['08:00', '21:00']);
  });

  it('counts alternate days from the start date', () => {
    expect(isAlternateDayOn('2026-09-16', DAY)).toBe(true);
    expect(isAlternateDayOn('2026-09-16', at(0, 0, 1))).toBe(false);
    expect(isAlternateDayOn('2026-09-16', at(0, 0, 2))).toBe(true);
    expect(isAlternateDayOn('2026-09-16', at(0, 0, -2))).toBe(false);
    const med = medicine({
      regimen: { type: 'alternateDay', startDate: '2026-09-16', slots: [fixed('a', '08:00')] },
    });
    expect(shownTimes(med, at(0, 0, 1))).toEqual([]);
  });

  it('uses the taper step dosage and stops after the last step', () => {
    const med = medicine({ regimen: taper });
    expect(taperStepOn(taper.steps, DAY)?.dosage).toBe('40 mg');
    expect(generateDay(med, at(0, 0, 1))?.medication.dosage).toBe('20 mg');
    expect(shownTimes(med, at(0, 0, 8))).toEqual([]);
  });

  it('wraps interval times past midnight', () => {
    expect(intervalTimes(8, '06:00')).toEqual(['06:00', '14:00', '22:00']);
    expect(intervalTimes(4, '06:00')).toEqual(['02:00', '06:00', '10:00', '14:00', '18:00', '22:00']);
    expect(intervalTimes(6, '22:00')).toEqual(['04:00', '10:00', '16:00', '22:00']);
    const med = medicine({ regimen: { type: 'interval', intervalHours: 8, firstDoseTime: '06:00' } });
    expect(generateDay(med, DAY)?.schedules.map((s) => s.id)).toEqual(['m1~0600', 'm1~1400', 'm1~2200']);
  });

  it('never schedules as-needed medicines', () => {
    const med = medicine({ regimen: { type: 'asNeeded' } });
    expect(generateDay(med, DAY)?.medication.isAsNeeded).toBe(true);
    expect(shownTimes(med)).toEqual([]);
  });

  it('picks the version for a day, ignoring one that starts tomorrow', () => {
    const med = medicine({
      versions: [
        version('v1', { type: 'daily', slots: [fixed('a', '08:00')] }),
        version('v2', { type: 'daily', slots: [fixed('b', '09:00')] }, at(0, 0, 1)),
      ],
    });
    expect(versionForDay(med, DAY)?.id).toBe('v1');
    expect(versionForDay(med, at(0, 0, 1))?.id).toBe('v2');
    expect(versionForDay(med, at(0, 0, -40))).toBeUndefined();
    expect(generateDay(med, at(0, 0, -40))).toBeNull();
  });
});

describe('filterDosesForDay', () => {
  const daily = { type: 'daily' as const, slots: [fixed('a', '07:00'), fixed('b', '07:30')] };

  it('hides doses that ended before the medicine was added', () => {
    const med = medicine({ regimen: daily, effectiveFrom: at(7, 20) });
    expect(shownTimes(med)).toEqual(['07:30']);
    expect(shownTimes(med, at(0, 0, 1))).toEqual(['07:00', '07:30']);
  });

  it('keeps a window dose while the window has not ended', () => {
    const med = medicine({
      regimen: { type: 'daily', slots: [windowSlot('w', 'morning'), windowSlot('e', 'evening')] },
      effectiveFrom: at(10, 0),
    });
    expect(shownTimes(med)).toEqual(['morning', 'evening']);
    expect(doseReferenceTime({ id: 'w', medicationId: 'm1', timing: { kind: 'window', window: 'morning' } }, DAY)).toEqual(at(11));
  });

  it('applies the stop rules on the stop day and after', () => {
    // High priority: grace 15 min. Stopped at 07:20 → 07:00 (grace 07:15) stays, 07:30 goes.
    const med = medicine({ regimen: daily, stoppedAt: at(7, 20) });
    expect(shownTimes(med)).toEqual(['07:00']);
    expect(shownTimes(med, at(0, 0, 1))).toEqual([]);
    expect(shownTimes(med, DAY, ['b'])).toEqual(['07:00', '07:30']);
  });
});

describe('nextDoseAt', () => {
  it('finds the next dose today, tomorrow, or later, or none', () => {
    const med = medicine({ regimen: { type: 'daily', slots: [fixed('a', '20:00')] } });
    expect(nextDoseAt(med, at(10))).toEqual(at(20));
    expect(nextDoseAt(med, at(21))).toEqual(at(20, 0, 1));
    const alt = medicine({
      regimen: { type: 'alternateDay', startDate: '2026-09-20', slots: [fixed('a', '08:00')] },
    });
    expect(nextDoseAt(alt, at(10))).toEqual(at(8, 0, 4));
    expect(nextDoseAt(alt, at(10), 2)).toBeNull();
    expect(nextDoseAt(medicine({ regimen: { type: 'asNeeded' } }), at(10))).toBeNull();
    expect(nextDoseAt(medicine({ stoppedAt: at(9) }), at(10))).toBeNull();
  });

  it('counts an open window as still to come', () => {
    const med = medicine({ regimen: { type: 'daily', slots: [windowSlot('w', 'morning')] } });
    expect(nextDoseAt(med, at(10))).toEqual(at(6));
  });
});
