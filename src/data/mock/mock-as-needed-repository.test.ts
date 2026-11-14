import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';

import { createLocalHub } from '../supabase/realtime-hub';

import { MockAsNeededRepository } from './mock-as-needed-repository';
import { MockMedicineRepository } from './mock-medicine-repository';
import { MockStore } from './mock-store';
import { followDoses, MockSupplyRepository } from './mock-supply-repository';
import { MockSupplyStore } from './mock-supply-store';
import { buildScenario } from './scenarios';
import { buildSupplyScenario } from './supply-scenarios';
import { at, DAY, fakeClock } from './test-helpers';

const MED = 'paracetamol';

function setup() {
  const store = new MockStore(buildScenario('medicines', DAY));
  const supplyStore = new MockSupplyStore(buildSupplyScenario('medicines', store.get().medicines));
  const clock = fakeClock(at(10));
  const hub = createLocalHub();
  const repo = new MockAsNeededRepository(clock, store, hub, followDoses(supplyStore));
  const supply = new MockSupplyRepository(supplyStore, store, hub, clock);
  const medicines = new MockMedicineRepository(clock, store);
  const left = async () => (await supply.list()).find((i) => i.medicationId === MED)?.remaining;
  const paracetamol = async () => (await repo.getDay(clock.now())).medicines.find((m) => m.medicationId === MED);
  const record = (requestId: string, acknowledgeRecent = false, medicationId = MED) =>
    repo.record(medicationId, { requestId, acknowledgeRecent });
  return { store, clock, hub, repo, medicines, left, paracetamol, record };
}

describe('MockAsNeededRepository (it-9 D2-D4 on the scenario clock)', () => {
  it('lists only active as-needed medicines with today\'s intakes and the last time (AN8)', async () => {
    const { repo, clock } = setup();
    const day = await repo.getDay(clock.now());
    expect(day.recentMinutes).toBe(60);
    expect(day.medicines.map((m) => m.name)).toEqual(['Paracetamol']);
    expect(day.medicines[0]).toMatchObject({ dosage: '500 mg', form: 'tablet', mealRelation: 'none', lastTakenAt: at(7, 40) });
    expect(day.medicines[0].todayIntakes).toEqual([
      { id: 'medicines-intake-2', medicationId: MED, takenAt: at(7, 40), undoUntil: at(9, 40) },
    ]);
  });

  it('records at the clock time, with Undo for two hours, and takes one from the count (AN2)', async () => {
    const { record, left, paracetamol, clock } = setup();
    expect(await left()).toBe(20);
    clock.set(at(14, 5));
    expect(await record('r1')).toEqual({
      ok: true,
      data: { id: 'r1', medicationId: MED, takenAt: at(14, 5), undoUntil: at(16, 5) },
    });
    expect(await left()).toBe(19);
    const med = await paracetamol();
    expect(med?.todayIntakes.map((i) => i.id)).toEqual(['r1', 'medicines-intake-2']);
    expect(med?.lastTakenAt).toEqual(at(14, 5));
  });

  it('the same request id again records nothing more (AN3)', async () => {
    const { record, left, paracetamol, clock, store } = setup();
    const first = await record('r1');
    clock.set(at(10, 1));
    expect(await record('r1')).toEqual(first);
    expect(await left()).toBe(19);
    expect((await paracetamol())?.todayIntakes).toHaveLength(2);
    // The same id for another medicine is refused.
    store.update((d) => ({ ...d, medicines: [...d.medicines, { ...d.medicines.find((m) => m.id === MED)!, id: 'ibuprofen', name: 'Ibuprofen' }] }));
    expect(await record('r1', false, 'ibuprofen')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('refuses an unknown, a scheduled and a stopped medicine, and writes nothing (AN4)', async () => {
    const { record, medicines, store } = setup();
    const before = store.get().intakes;
    expect(await record('r1', false, 'nope')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await record('r1', false, 'metformin')).toEqual({
      ok: false,
      error: { code: 'NOT_AS_NEEDED', message: 'Metformin now has set times, so its doses are on your schedule. Nothing was recorded.' },
    });
    await medicines.stop(MED);
    expect(await record('r1')).toMatchObject({ ok: false, error: { code: 'STOPPED' } });
    expect(store.get().intakes).toEqual(before);
  });

  it('a switch to as-needed that starts tomorrow is not recordable today (C65)', async () => {
    const { record, medicines, repo, clock } = setup();
    const metformin = (await medicines.get('metformin'))!;
    const saved = await medicines.update('metformin', {
      name: metformin.name, dosage: metformin.dosage, form: metformin.form, mealRelation: metformin.mealRelation,
      priority: 'high', regimen: { type: 'asNeeded' },
    });
    expect(saved).toMatchObject({ ok: true, data: { changesStartTomorrow: true } });
    expect(await record('r1', false, 'metformin')).toMatchObject({ ok: false, error: { code: 'NOT_AS_NEEDED' } });
    expect((await repo.getDay(clock.now())).medicines.map((m) => m.name)).toEqual(['Paracetamol']);
    clock.set(at(0, 1, 1));
    expect((await repo.getDay(clock.now())).medicines.map((m) => m.name)).toEqual(['Metformin', 'Paracetamol']);
    expect((await record('r1', false, 'metformin')).ok).toBe(true);
  });

  it('asks again inside 60 minutes, with the last time, and never blocks (AN5)', async () => {
    const { record, left, clock } = setup();
    clock.set(at(8, 39));
    const asked = await record('r1');
    expect(asked).toMatchObject({ ok: false, error: { code: 'RECENT_INTAKE' } });
    expect(asked.ok ? '' : asked.error.message).toMatch(/^You recorded Paracetamol at 7:40.am, 59 minutes ago\./);
    expect(await left()).toBe(20);
    expect((await record('r1', true)).ok).toBe(true);
    expect(await left()).toBe(19);
    // At exactly 60 minutes there is no question.
    clock.set(at(9, 39));
    expect((await record('r2')).ok).toBe(true);
  });

  it('a withdrawn intake never asks (AN5)', async () => {
    const { record, repo, clock } = setup();
    clock.set(at(12));
    expect((await record('r1')).ok).toBe(true);
    expect((await repo.withdraw('r1')).ok).toBe(true);
    clock.set(at(12, 5));
    expect((await record('r2')).ok).toBe(true);
  });

  it('Undo keeps the row, leaves the list, and gives back exactly what was taken (AN6)', async () => {
    const { record, repo, left, paracetamol, store, clock } = setup();
    clock.set(at(14, 5));
    await record('r1');
    clock.set(at(16, 4));
    expect(await repo.withdraw('r1')).toEqual({ ok: true, data: null });
    expect(await left()).toBe(20);
    const med = await paracetamol();
    expect(med?.todayIntakes.map((i) => i.id)).toEqual(['medicines-intake-2']);
    expect(med?.lastTakenAt).toEqual(at(7, 40));
    expect(store.get().intakes.find((i) => i.id === 'r1')?.withdrawnAt).toBe(at(16, 4).toISOString());
    // Again, and a spent request id.
    expect(await repo.withdraw('r1')).toMatchObject({ ok: false, error: { code: 'UNDO_EXPIRED' } });
    expect(await record('r1')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await left()).toBe(20);
  });

  it('Undo ends at two hours, is refused for an unknown intake, and works on a stopped medicine (AN6)', async () => {
    const { record, repo, medicines, clock } = setup();
    clock.set(at(14, 5));
    await record('r1');
    await record('r2', true);
    expect(await repo.withdraw('nope')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    await medicines.stop(MED);
    expect((await repo.withdraw('r2')).ok).toBe(true);
    clock.set(at(16, 5));
    expect(await repo.withdraw('r1')).toEqual({
      ok: false,
      error: { code: 'UNDO_EXPIRED', message: AS_NEEDED_COPY.undoExpired },
    });
  });

  it('a record at a count of 0 is never blocked and gives nothing back', async () => {
    const { record, repo, left, store } = setup();
    const supplyStore = new MockSupplyStore(buildSupplyScenario('empty', []));
    const bare = new MockAsNeededRepository(fakeClock(at(10)), store, createLocalHub(), followDoses(supplyStore));
    expect((await bare.record(MED, { requestId: 'z1', acknowledgeRecent: false })).ok).toBe(true);
    expect((await bare.withdraw('z1')).ok).toBe(true);
    expect(supplyStore.ledger(MED).remaining).toBe(0);
    expect(await left()).toBe(20);
    expect((await record('r1')).ok).toBe(true);
    expect((await repo.withdraw('r1')).ok).toBe(true);
  });

  it('notifies subscribers on a write and through the hub', async () => {
    const { record, repo, hub } = setup();
    const listener = jest.fn();
    const off = repo.subscribe(listener);
    await record('r1');
    expect(listener).toHaveBeenCalled();
    listener.mockClear();
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
