import type { MedicineInput, Regimen } from '../types';

import { payloadFromInput } from './medicine-payload';

function input(regimen: Regimen, overrides: Partial<MedicineInput> = {}): MedicineInput {
  return {
    name: '  Metformin ',
    dosage: ' 500 mg ',
    form: ' tablet ',
    mealRelation: 'beforeMeal',
    priority: 'high',
    regimen,
    ...overrides,
  };
}

describe('payloadFromInput (plan D5)', () => {
  it('trims, maps the meal to snake case and adds the id on update', () => {
    const payload = payloadFromInput(input({ type: 'asNeeded' }), 'med-uuid');
    expect(payload).toEqual({
      id: 'med-uuid',
      name: 'Metformin',
      dosage: '500 mg',
      form: 'tablet',
      meal_requirement: 'before_meal',
      priority: 'high',
      regimen: { type: 'asNeeded' },
    });
    expect(payloadFromInput(input({ type: 'asNeeded' }, { mealRelation: 'afterMeal' })).meal_requirement).toBe('after_meal');
    expect(payloadFromInput(input({ type: 'asNeeded' }, { mealRelation: 'none' }))).not.toHaveProperty('id');
  });

  it('strips client ids from every regimen', () => {
    const slots = [{ id: 'slot-1', timing: { kind: 'fixed' as const, time: '08:00' } }, { id: 'slot-2', timing: { kind: 'window' as const, window: 'evening' as const }, mealRelation: 'afterMeal' as const }];
    const expectedSlots = [{ timing: { kind: 'fixed', time: '08:00' } }, { timing: { kind: 'window', window: 'evening' }, mealRelation: 'afterMeal' }];
    expect(payloadFromInput(input({ type: 'daily', slots })).regimen).toEqual({ type: 'daily', slots: expectedSlots });
    expect(payloadFromInput(input({ type: 'alternateDay', startDate: '2026-09-16', slots })).regimen).toEqual({
      type: 'alternateDay',
      startDate: '2026-09-16',
      slots: expectedSlots,
    });
    const steps = [{ id: 'st', dosage: ' 40 mg ', startDate: '2026-09-01', endDate: '2026-09-07' }];
    expect(payloadFromInput(input({ type: 'tapering', steps, slots })).regimen).toEqual({
      type: 'tapering',
      steps: [{ dosage: '40 mg', startDate: '2026-09-01', endDate: '2026-09-07' }],
      slots: expectedSlots,
    });
    expect(payloadFromInput(input({ type: 'interval', intervalHours: 8, firstDoseTime: '06:00' })).regimen).toEqual({
      type: 'interval',
      intervalHours: 8,
      firstDoseTime: '06:00',
    });
  });
});
