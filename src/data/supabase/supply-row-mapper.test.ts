import { supplyItemFromRow } from './supply-row-mapper';
import { MED_ID, supplyRow } from './test-helpers';

describe('supplyItemFromRow (it-5 D9)', () => {
  it('maps a low row, snake to camel', () => {
    expect(supplyItemFromRow(supplyRow())).toEqual({
      medicationId: MED_ID,
      name: 'Metformin',
      dosage: '500 mg',
      form: 'tablet',
      isAsNeeded: false,
      remaining: 4,
      thresholdDays: 3,
      dosesPerDay: 2,
      daysLeft: 2,
      state: 'low',
      lastCountedAt: new Date('2026-11-10T01:00:00Z'),
    });
  });

  it.each([
    [{ is_low: false, remaining_units: 42, days_remaining: '21.0' }, 'ok'],
    [{ is_out: true, remaining_units: 0, days_remaining: 0 }, 'out'],
    [{ is_as_needed: true, is_low: false, doses_per_day: null, days_remaining: null }, 'asNeeded'],
    [{ is_as_needed: true, is_out: true, remaining_units: 0, doses_per_day: null, days_remaining: null }, 'out'],
  ])('%o → %s', (overrides, state) => {
    expect(supplyItemFromRow(supplyRow(overrides))?.state).toBe(state);
  });

  it('untracked → notCounted with no count and no estimate', () => {
    const item = supplyItemFromRow(supplyRow({ is_tracked: false, remaining_units: 0, last_refill_at: null, is_low: false }));
    expect(item).toMatchObject({ state: 'notCounted', remaining: null, daysLeft: null, lastCountedAt: null });
  });

  it('numeric strings are accepted; a null form becomes empty', () => {
    expect(supplyItemFromRow(supplyRow({ doses_per_day: '0.5', days_remaining: '8.0', form: null }))).toMatchObject({
      dosesPerDay: 0.5,
      daysLeft: 8,
      form: '',
    });
  });

  it.each([
    ['not an object', 'x'],
    ['an array', []],
    ['a missing id', supplyRow({ medication_id: undefined })],
    ['a bad count', supplyRow({ remaining_units: 'many' })],
    ['a negative count', supplyRow({ remaining_units: -1 })],
    ['a null count', supplyRow({ remaining_units: null })],
    ['a bad estimate', supplyRow({ days_remaining: 'soon' })],
    ['an empty numeric string', supplyRow({ doses_per_day: ' ' })],
    ['an infinite number', supplyRow({ doses_per_day: Infinity })],
    ['a missing threshold', supplyRow({ refill_threshold_days: null })],
    ['a bad date', supplyRow({ last_refill_at: 'yesterday' })],
    ['a missing flag', supplyRow({ is_low: undefined })],
    ['a numeric form', supplyRow({ form: 3 })],
  ])('%s → null', (_label, row) => {
    expect(supplyItemFromRow(row)).toBeNull();
  });
});
