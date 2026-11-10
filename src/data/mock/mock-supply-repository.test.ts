import { createLocalHub } from '../supabase/realtime-hub';

import { MockDoseRepository } from './mock-dose-repository';
import { MockStore } from './mock-store';
import { followDoses, MockSupplyRepository } from './mock-supply-repository';
import { MockSupplyStore } from './mock-supply-store';
import { buildScenario, type ScenarioName } from './scenarios';
import { buildSupplyScenario } from './supply-scenarios';
import { at, DAY, fakeClock } from './test-helpers';

function setup(scenario: ScenarioName = 'medicines') {
  const store = new MockStore(buildScenario(scenario, DAY));
  const supplyStore = new MockSupplyStore(buildSupplyScenario(scenario, store.get().medicines));
  const clock = fakeClock();
  const hub = createLocalHub();
  const doses = new MockDoseRepository(clock, store, scenario, () => undefined, () => DAY, followDoses(supplyStore));
  // 20:30: Metformin's 21:00 dose is open.
  clock.set(at(20, 30));
  const supply = new MockSupplyRepository(supplyStore, store, hub, clock);
  const find = async (name: string) => (await supply.list()).find((i) => i.name === name);
  const metforminDose = async () =>
    (await doses.getDay(DAY)).doses.find((d) => d.medication.name === 'Metformin' && d.state === 'due');
  return { store, supplyStore, hub, doses, supply, find, metforminDose, clock };
}

describe('MockSupplyRepository (it-5 D9)', () => {
  it('has the scenario fixtures', async () => {
    const { supply, find } = setup();
    expect(await find('Metformin')).toMatchObject({ remaining: 4, state: 'low', daysLeft: 2, thresholdDays: 3 });
    expect(await find('Amlodipine')).toMatchObject({ remaining: 42, state: 'ok', thresholdDays: 5, daysLeft: 42 });
    expect(await find('Amoxicillin')).toMatchObject({ remaining: null, state: 'notCounted', lastCountedAt: null });
    expect((await find('Metformin'))?.lastCountedAt).toBeInstanceOf(Date);
    expect(await find('Paracetamol')).toMatchObject({ remaining: 20, state: 'asNeeded', daysLeft: null });
    expect(await find('Prednisone')).toBeUndefined();
    expect((await supply.list())[0].name).toBe('Metformin');
  });

  it('empty has no supply at all', async () => {
    const { supply } = setup('empty');
    expect(await supply.list()).toEqual([]);
  });

  it('parity with D2: confirm 3, Undo 4, skip 4', async () => {
    const { doses, find, metforminDose } = setup();
    const dose = await metforminDose();
    expect(dose).toBeDefined();
    expect((await doses.confirm(dose!.id, { late: false })).ok).toBe(true);
    expect((await find('Metformin'))?.remaining).toBe(3);
    expect((await doses.withdraw(dose!.id)).ok).toBe(true);
    expect((await find('Metformin'))?.remaining).toBe(4);
    expect((await doses.skip(dose!.id)).ok).toBe(true);
    expect((await find('Metformin'))?.remaining).toBe(4);
  });

  it('at 0 a confirm still succeeds and the count stays 0; Undo gives nothing back', async () => {
    const { doses, supply, find, metforminDose } = setup();
    expect((await supply.recordCount('metformin', 0)).ok).toBe(true);
    expect((await find('Metformin'))?.state).toBe('out');
    const dose = await metforminDose();
    expect((await doses.confirm(dose!.id, { late: false })).ok).toBe(true);
    expect((await find('Metformin'))?.remaining).toBe(0);
    await doses.withdraw(dose!.id);
    expect((await find('Metformin'))?.remaining).toBe(0);
  });

  it('recordCount and setThreshold emit and return the new item', async () => {
    const { supply, hub } = setup();
    const heard = jest.fn();
    hub.listen(heard);
    expect(await supply.recordCount('metformin', 60)).toMatchObject({
      ok: true,
      data: { remaining: 60, state: 'ok', daysLeft: 30, lastCountedAt: at(20, 30) },
    });
    expect(await supply.recordCount('amoxicillin', 9)).toMatchObject({ ok: true, data: { remaining: 9, state: 'low' } });
    expect(await supply.setThreshold('amlodipine', 7)).toMatchObject({ ok: true, data: { thresholdDays: 7 } });
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('rejects bad values and unknown or stopped medicines', async () => {
    const { supply } = setup();
    expect(await supply.recordCount('metformin', -1)).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(await supply.setThreshold('metformin', 15)).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(await supply.recordCount('prednisone', 5)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await supply.setThreshold('nope', 5)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('subscribers hear supply, medicine and hub changes, and can unsubscribe', () => {
    const { supply, supplyStore, store, hub } = setup();
    const listener = jest.fn();
    const off = supply.subscribe(listener);
    supplyStore.setThreshold('metformin', 2);
    store.replace(store.get());
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(3);
    off();
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
