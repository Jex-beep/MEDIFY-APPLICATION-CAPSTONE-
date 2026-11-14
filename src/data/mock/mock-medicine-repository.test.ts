import type { Medicine, MedicineInput, Regimen } from '../types';

import { createScenarioClock } from './mock-clock';
import { MockDoseRepository } from './mock-dose-repository';
import { MockMedicineRepository } from './mock-medicine-repository';
import { MockStore } from './mock-store';
import { medicineSummary } from '@/domain/medicine-summary';

import { buildScenario } from './scenarios';
import { at, DAY, fakeClock, fixed, medicine } from './test-helpers';

function setup(medicines: Medicine[] = [], now: Date = at(10)) {
  const clock = fakeClock();
  const store = new MockStore({
    baseTime: now,
    intakes: [],
    profile: { id: 'p', displayName: 'Rosa' },
    medicines,
    events: [],
  });
  const doses = new MockDoseRepository(clock, store);
  const meds = new MockMedicineRepository(clock, store);
  return { clock, store, doses, meds };
}

function input(regimen: Regimen, patch: Partial<MedicineInput> = {}): MedicineInput {
  return {
    name: 'Losartan',
    dosage: '50 mg',
    form: 'tablet',
    mealRelation: 'none',
    priority: 'high',
    regimen,
    ...patch,
  };
}

const dailyAt = (...times: string[]): Regimen => ({
  type: 'daily',
  slots: times.map((t, i) => fixed(`x${i}`, t)),
});

async function todayTimes(doses: MockDoseRepository, day: Date = DAY) {
  const views = (await doses.getDay(day)).doses;
  return views.map((v) => `${v.medication.name} ${v.scheduledAt.getHours()}:${v.state}`);
}

describe('MockMedicineRepository create', () => {
  it('notifies, puts the dose on Today and reports the first dose', async () => {
    const { doses, meds } = setup();
    const listener = jest.fn();
    doses.subscribe(listener);
    const result = await meds.create(input(dailyAt('20:00')));
    expect(listener).toHaveBeenCalled();
    expect(result.ok && result.data.nextDoseAt).toEqual(at(20));
    expect(result.ok && result.data.medicine.id).toMatch(/^med-\d+$/);
    expect(await todayTimes(doses)).toEqual(['Losartan 20:notYetOpen']);
  });

  it('never shows a dose that was over before the medicine was added', async () => {
    const { clock, doses, meds } = setup([], at(7, 20));
    clock.set(at(7, 20));
    await meds.create(input(dailyAt('07:00', '07:30')));
    expect(await todayTimes(doses)).toEqual(['Losartan 7:due']);
    clock.set(at(9));
    expect(await todayTimes(doses)).toEqual(['Losartan 7:notConfirmed']);
    expect((await doses.getDay(at(0, 0, 1))).doses).toHaveLength(2);
  });

  it('rejects invalid input and writes nothing', async () => {
    const { meds, store } = setup();
    const listener = jest.fn();
    meds.subscribe(listener);
    const result = await meds.create(input(dailyAt(), { name: '' }));
    expect(!result.ok && result.error.code).toBe('VALIDATION');
    expect(!result.ok && result.error.message).toBe(
      'Enter the medicine name, as written on the label.',
    );
    expect(store.get().medicines).toEqual([]);
    expect(listener).not.toHaveBeenCalled();
  });

  it('never puts an as-needed medicine on Today', async () => {
    const { doses, meds } = setup();
    const result = await meds.create(input({ type: 'asNeeded' }));
    expect(result.ok && result.data.nextDoseAt).toBeNull();
    expect(await todayTimes(doses)).toEqual([]);
  });

  it('shows the taper step dosage and nothing on an alternate off-day', async () => {
    const { doses, meds } = setup();
    await meds.create(
      input({
        type: 'tapering',
        steps: [{ id: 's', dosage: '40 mg', startDate: '2026-09-16', endDate: '2026-09-22' }],
        slots: [fixed('t', '20:00')],
      }),
    );
    expect((await doses.getDay(DAY)).doses[0].medication.dosage).toBe('40 mg');
    const alternate = setup();
    await alternate.meds.create(
      input({ type: 'alternateDay', startDate: '2026-09-17', slots: [fixed('t', '20:00')] }),
    );
    expect(await todayTimes(alternate.doses)).toEqual([]);
  });
});

describe('MockMedicineRepository update', () => {
  it('starts new times today when no dose has begun', async () => {
    const { clock, doses, meds } = setup([medicine({ id: 'm', regimen: dailyAt('09:00') })], at(7));
    clock.set(at(7));
    const preview = await meds.previewUpdate('m', input(dailyAt('10:00')));
    expect(preview.changesStartTomorrow).toBe(false);
    const result = await meds.update('m', input(dailyAt('10:00')));
    expect(result.ok && result.data.changesStartTomorrow).toBe(false);
    expect(await todayTimes(doses)).toEqual(['Losartan 10:notYetOpen']);
  });

  it('keeps a confirmed 08:00 and adds no 09:00 today after an edit (blocking)', async () => {
    const { clock, doses, meds } = setup([medicine({ id: 'm', regimen: dailyAt('08:00') })], at(8));
    clock.set(at(8, 3));
    const confirmed = await doses.confirm('x0@2026-09-16', { late: false });
    expect(confirmed.ok).toBe(true);
    clock.set(at(8, 30));
    expect((await meds.previewUpdate('m', input(dailyAt('09:00')))).changesStartTomorrow).toBe(true);
    const result = await meds.update('m', input(dailyAt('09:00')));
    expect(result.ok && result.data.changesStartTomorrow).toBe(true);
    expect(result.ok && result.data.nextDoseAt).toEqual(at(9, 0, 1));
    for (const time of [at(8, 30), at(9, 30), at(23)]) {
      clock.set(time);
      const views = (await doses.getDay(DAY)).doses;
      expect(views.map((v) => v.scheduledAt.getHours())).toEqual([8]);
    }
    const tomorrow = (await doses.getDay(at(0, 0, 1))).doses;
    expect(tomorrow.map((v) => v.scheduledAt.getHours())).toEqual([9]);
  });
});

describe('MockMedicineRepository stop and start', () => {
  const twice = () => medicine({ id: 'm', regimen: dailyAt('08:00', '20:00') });

  it('stops: hides future doses, keeps recorded ones, refuses new records', async () => {
    const { clock, doses, meds, store } = setup([twice()], at(8));
    clock.set(at(8, 5));
    await doses.confirm('x0@2026-09-16', { late: false });
    clock.set(at(12));
    const stopped = await meds.stop('m');
    expect(stopped.ok && stopped.data.stoppedAt).toBe(at(12).toISOString());
    expect(await todayTimes(doses)).toEqual(['Metformin 8:confirmed']);
    const confirm = await doses.confirm('x1@2026-09-16', { late: false });
    expect(!confirm.ok && confirm.error.code).toBe('NOT_FOUND');
    expect(!confirm.ok && confirm.error.message).toBe(
      'This medicine has been stopped, so this dose can no longer be recorded.',
    );
    const undo = await doses.withdraw('x0@2026-09-16');
    expect(!undo.ok && undo.error.message).toBe(
      'This medicine has been stopped, so this dose can no longer be recorded.',
    );
    expect(store.get().events).toHaveLength(1);
    const again = await meds.stop('m');
    expect(!again.ok && again.error.message).toBe('Metformin is already stopped.');
    expect((await doses.getDay(at(0, 0, 1))).doses).toEqual([]);
  });

  it('starts again with only doses after the restart', async () => {
    const { clock, doses, meds } = setup([twice()], at(7));
    clock.set(at(7));
    await meds.stop('m');
    clock.set(at(9));
    const started = await meds.start('m');
    expect(started.ok && started.data.stoppedAt).toBeNull();
    expect(await todayTimes(doses)).toEqual(['Metformin 20:notYetOpen']);
    const active = await meds.start('m');
    expect(!active.ok && active.error.code).toBe('NOT_STOPPED');
    expect(!active.ok && active.error.message).toBe('Metformin is already on your schedule.');
  });

  it('start again after an edit for tomorrow keeps today as it was (no duplicate dose)', async () => {
    const { clock, doses, meds, store } = setup([medicine({ id: 'm', regimen: dailyAt('08:00') })], at(8));
    clock.set(at(8, 3));
    expect((await doses.confirm('x0@2026-09-16', { late: false })).ok).toBe(true);
    clock.set(at(8, 15));
    const edit = await meds.update('m', input(dailyAt('09:00'), { name: 'Metformin' }));
    expect(edit.ok && edit.data.changesStartTomorrow).toBe(true);
    clock.set(at(8, 30));
    await meds.stop('m');
    clock.set(at(8, 45));
    expect((await meds.start('m')).ok).toBe(true);
    for (const time of [at(8, 45), at(9, 30), at(23)]) {
      clock.set(time);
      const views = (await doses.getDay(DAY)).doses;
      const taken = (state: string) => (state === 'loggedRecently' ? 'confirmed' : state);
      expect(views.map((v) => `${v.scheduledAt.getHours()}:${taken(v.state)}`)).toEqual([
        '8:confirmed',
      ]);
    }
    const tomorrow = (await doses.getDay(at(0, 0, 1))).doses;
    expect(tomorrow.map((v) => v.scheduledAt.getHours())).toEqual([9]);
    const stored = store.get().medicines[0];
    expect(medicineSummary(stored, at(23))).toMatch(/ \(new times from tomorrow\)$/);
  });

  it('keeps an interval dose confirmed across stop and start (version-independent ids)', async () => {
    const every4 = medicine({
      id: 'amox',
      regimen: { type: 'interval', intervalHours: 4, firstDoseTime: '06:00' },
    });
    const { clock, doses, meds, store } = setup([every4], at(6));
    clock.set(at(6, 5));
    expect((await doses.confirm('amox~0600@2026-09-16', { late: false })).ok).toBe(true);
    clock.set(at(6, 10));
    await meds.stop('amox');
    clock.set(at(6, 15));
    await meds.start('amox');
    const views = (await doses.getDay(DAY)).doses;
    const six = views.filter((v) => v.scheduledAt.getHours() === 6);
    expect(six.map((v) => v.state)).toEqual(['loggedRecently']);
    expect(six[0].guardEndsAt).toEqual(at(8, 5));
    const again = await doses.confirm('amox~0600@2026-09-16', { late: false });
    expect(!again.ok && again.error.code).toBe('ALREADY_RECORDED');
    expect(store.get().events).toHaveLength(1);
    // 10:00 opens at 09:00, after the guard; the guard would block it at 08:00 otherwise.
    expect(views.find((v) => v.scheduledAt.getHours() === 10)?.state).toBe('notYetOpen');
  });

  it('returns NOT_FOUND for unknown medicines', async () => {
    const { meds } = setup();
    expect(await meds.get('nope')).toBeNull();
    const message =
      'We could not find this medicine. It may have been removed. Go back to your list and try again.';
    for (const result of [
      await meds.update('nope', input(dailyAt('08:00'))),
      await meds.stop('nope'),
      await meds.start('nope'),
    ]) {
      expect(!result.ok && result.error).toEqual({ code: 'NOT_FOUND', message });
    }
    expect(await meds.previewUpdate('nope', input(dailyAt('08:00')))).toEqual({
      changesStartTomorrow: false,
    });
  });
});

describe('medicines scenario', () => {
  it('lists active medicines by name, then stopped ones', async () => {
    const clock = createScenarioClock(new Date());
    const store = new MockStore(buildScenario('medicines', new Date(2026, 8, 16)));
    const doses = new MockDoseRepository(clock, store, 'medicines');
    const meds = new MockMedicineRepository(clock, store);
    const names = (await meds.list()).map((m) => m.name);
    expect(names).toEqual([
      'Amlodipine',
      'Amoxicillin',
      'Metformin',
      'Paracetamol',
      'Vitamin D',
      'Prednisone',
    ]);
    expect((await meds.get('metformin'))?.name).toBe('Metformin');
    const today = (await doses.getDay(clock.now())).doses.map((d) => d.medication.name);
    expect(today).not.toContain('Prednisone');
    expect(today).not.toContain('Paracetamol');
    expect(today.filter((n) => n === 'Amoxicillin')).toHaveLength(3);
  });
});
