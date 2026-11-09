import type { DoseView, Medicine, MedicineInput } from '@/data/types';
import { at, DAY, fixed, medicine } from '@/data/mock/test-helpers';

import {
  isRegimenChanged,
  newMedicine,
  planUpdate,
  startMedicine,
  stopMedicine,
  type IdFactory,
} from './medicine-change';
import { filterDosesForDay, generateDay } from './regimen';

function ids(): IdFactory {
  let n = 0;
  return (kind) => {
    n += 1;
    return `${kind}-${n}`;
  };
}

const input: MedicineInput = {
  name: ' Metformin ',
  dosage: '500 mg',
  form: 'tablet',
  mealRelation: 'none',
  priority: 'high',
  regimen: { type: 'daily', slots: [fixed('x', '08:00')] },
};

function view(state: DoseView['state'], opensAt: Date, medId = 'm1'): DoseView {
  return { medication: { id: medId }, state, opensAt } as unknown as DoseView;
}

describe('newMedicine', () => {
  it('creates a medicine with one version from now and fresh slot ids', () => {
    const med = newMedicine(input, 'acc', at(7, 20), ids());
    expect(med.name).toBe('Metformin');
    expect(med.versions).toHaveLength(1);
    expect(med.versions[0].effectiveFrom).toBe(at(7, 20).toISOString());
    const regimen = med.versions[0].regimen;
    expect(regimen.type === 'daily' && regimen.slots[0].id).toBe('slot-3');
  });
});

describe('planUpdate', () => {
  const med = medicine();

  it('applies plain field changes without a new version', () => {
    const plan = planUpdate(med, { ...input, name: 'Metformin XR', regimen: { type: 'daily', slots: [fixed('other', '08:00')] } }, at(10), [], ids());
    expect(plan.medicine.name).toBe('Metformin XR');
    expect(plan.medicine.versions).toHaveLength(1);
    expect(plan.changesStartTomorrow).toBe(false);
  });

  it('starts a regimen edit now when today has not begun', () => {
    const plan = planUpdate(med, { ...input, regimen: { type: 'daily', slots: [fixed('x', '09:00')] } }, at(6), [view('notYetOpen', at(7))], ids());
    expect(plan.changesStartTomorrow).toBe(false);
    expect(plan.medicine.versions[1].effectiveFrom).toBe(at(6).toISOString());
  });

  it('starts a regimen edit tomorrow after a dose was confirmed', () => {
    const plan = planUpdate(med, { ...input, regimen: { type: 'daily', slots: [fixed('x', '09:00')] } }, at(8, 30), [view('loggedRecently', at(7))], ids());
    expect(plan.changesStartTomorrow).toBe(true);
    expect(plan.medicine.versions[1].effectiveFrom).toBe(at(0, 0, 1).toISOString());
  });

  it('treats a priority-only change the same way', () => {
    const plan = planUpdate(med, { ...input, priority: 'low' }, at(7, 30), [view('due', at(7))], ids());
    expect(plan.changesStartTomorrow).toBe(true);
    expect(plan.medicine.versions[1].priority).toBe('low');
  });

  it('ignores doses of other medicines', () => {
    const plan = planUpdate(med, { ...input, priority: 'low' }, at(7, 30), [view('due', at(7), 'other')], ids());
    expect(plan.changesStartTomorrow).toBe(false);
  });

  it('replaces a pending version on a second edit the same day', () => {
    const first = planUpdate(med, { ...input, regimen: { type: 'daily', slots: [fixed('x', '09:00')] } }, at(9), [view('confirmed', at(7))], ids());
    const second = planUpdate(first.medicine, { ...input, regimen: { type: 'daily', slots: [fixed('x', '10:00')] } }, at(9, 30), [view('confirmed', at(7))], ids());
    expect(second.medicine.versions).toHaveLength(2);
    const latest = second.medicine.versions[1].regimen;
    expect(latest.type === 'daily' && latest.slots[0].timing).toEqual({ kind: 'fixed', time: '10:00' });
  });
});

describe('stop and start', () => {
  it('stops once and rejects a second stop', () => {
    const stopped = stopMedicine(medicine(), at(9));
    expect(stopped.ok && stopped.data.stoppedAt).toBe(at(9).toISOString());
    if (!stopped.ok) throw new Error('expected ok');
    const again = stopMedicine(stopped.data, at(10));
    expect(!again.ok && again.error.code).toBe('ALREADY_STOPPED');
    expect(!again.ok && again.error.message).toBe('Metformin is already stopped.');
  });

  it('starts again with a new version id and the same slot ids', () => {
    const started = startMedicine(medicine({ stoppedAt: at(8) }), at(12), ids());
    if (!started.ok) throw new Error('expected ok');
    const [first, copy] = started.data.versions;
    expect(started.data.stoppedAt).toBeNull();
    expect(copy.id).not.toBe(first.id);
    expect(copy.effectiveFrom).toBe(at(12).toISOString());
    expect(copy.regimen).toEqual(first.regimen);
    const active = startMedicine(medicine(), at(12), ids());
    expect(!active.ok && active.error.code).toBe('NOT_STOPPED');
  });
});

describe('start again after an edit that starts tomorrow (D4 + D5)', () => {
  it('copies the version in effect now and keeps the pending one after it', () => {
    const med = medicine({ id: 'm', regimen: { type: 'daily', slots: [fixed('a', '08:00')] } });
    const edited = planUpdate(
      med,
      { ...input, regimen: { type: 'daily', slots: [fixed('x', '09:00')] } },
      at(8, 15),
      [view('loggedRecently', at(7), 'm')],
      ids(),
    );
    expect(edited.changesStartTomorrow).toBe(true);
    const stopped = stopMedicine(edited.medicine, at(8, 30));
    if (!stopped.ok) throw new Error('expected ok');
    const started = startMedicine(stopped.data, at(8, 45), ids());
    if (!started.ok) throw new Error('expected ok');
    const [first, copy, pending] = started.data.versions;
    expect(started.data.versions).toHaveLength(3);
    expect(copy.regimen).toEqual(first.regimen);
    expect(copy.id).not.toBe(first.id);
    expect(copy.effectiveFrom).toBe(at(8, 45).toISOString());
    expect(pending).toEqual(edited.medicine.versions[1]);
    expect(pending.effectiveFrom).toBe(at(0, 0, 1).toISOString());
  });
});

describe('isRegimenChanged', () => {
  it('ignores ids and per-time meal overrides', () => {
    const a = { type: 'daily' as const, slots: [{ ...fixed('a', '08:00'), mealRelation: 'afterMeal' as const }] };
    expect(isRegimenChanged(a, { type: 'daily', slots: [fixed('b', '08:00')] })).toBe(false);
    expect(isRegimenChanged(a, { type: 'daily', slots: [fixed('a', '09:00')] })).toBe(true);
    expect(isRegimenChanged(a, { type: 'asNeeded' })).toBe(true);
    const t1 = { type: 'tapering' as const, steps: [{ id: '1', dosage: '40 mg', startDate: '2026-09-01', endDate: '2026-09-07' }], slots: [] };
    const t2 = { ...t1, steps: [{ ...t1.steps[0], id: '2' }] };
    expect(isRegimenChanged(t1, t2)).toBe(false);
    const alt = { type: 'alternateDay' as const, startDate: '2026-09-16', slots: [] };
    expect(isRegimenChanged(alt, { ...alt, startDate: '2026-09-17' })).toBe(true);
  });
});

describe('Start again keeps a dose missed before the stop (it-2 MUST-FIX, D16)', () => {
  it('shows 02:00 as missed and hides 05:30, which fell while stopped', () => {
    const regimen = { type: 'interval' as const, intervalHours: 4 as const, firstDoseTime: '06:00' };
    const other = { type: 'interval' as const, intervalHours: 4 as const, firstDoseTime: '05:30' };
    const restart = (regimenSpec: typeof regimen | typeof other) => {
      const med = medicine({ id: 'iv', regimen: regimenSpec });
      const stopped = stopMedicine(med, at(5));
      if (!stopped.ok) throw new Error('expected ok');
      const started = startMedicine(stopped.data, at(6), ids());
      if (!started.ok) throw new Error('expected ok');
      return started.data;
    };

    const a = restart(regimen);
    expect(a.versions[a.versions.length - 1].resumedAfterStopAt).toBe(at(5).toISOString());
    const shownA = shownTimesOn(a);
    expect(shownA).toContain('02:00');
    expect(shownA).toContain('06:00');

    const shownB = shownTimesOn(restart(other));
    expect(shownB).toContain('01:30');
    expect(shownB).not.toContain('05:30');
    expect(shownB).toContain('09:30');
  });
});

function shownTimesOn(med: Medicine): string[] {
  const generated = generateDay(med, DAY);
  if (!generated) return [];
  const candidates = generated.schedules.map((schedule) => ({ schedule, hasEvent: false }));
  return filterDosesForDay(med, generated, DAY, candidates).map((d) =>
    d.schedule.timing.kind === 'fixed' ? d.schedule.timing.time : d.schedule.timing.window,
  );
}
