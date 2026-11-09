import { medicineFromEmbedded, medicineFromRows } from './medicine-row-mapper';
import { parseRegimen } from './parse-regimen';
import { iso, MED_ID, medicineRow } from './test-helpers';

const slot = (id: string, time: string) => ({ id, timing: { kind: 'fixed', time } });

describe('parseRegimen', () => {
  it('parses all five regimens', () => {
    expect(parseRegimen({ type: 'daily', slots: [slot('a', '08:00')] })).toEqual({ type: 'daily', slots: [slot('a', '08:00')] });
    expect(parseRegimen({ type: 'alternateDay', startDate: '2026-09-16', slots: [{ id: 'w', timing: { kind: 'window', window: 'morning' } }] }))
      .toEqual({ type: 'alternateDay', startDate: '2026-09-16', slots: [{ id: 'w', timing: { kind: 'window', window: 'morning' } }] });
    const steps = [{ id: 's', dosage: '40 mg', startDate: '2026-09-01', endDate: '2026-09-07' }];
    expect(parseRegimen({ type: 'tapering', steps, slots: [slot('a', '08:00')] })?.type).toBe('tapering');
    expect(parseRegimen({ type: 'interval', intervalHours: 8, firstDoseTime: '06:00' })).toEqual({
      type: 'interval',
      intervalHours: 8,
      firstDoseTime: '06:00',
    });
    expect(parseRegimen({ type: 'asNeeded' })).toEqual({ type: 'asNeeded' });
  });

  it('keeps a valid per-time meal relation', () => {
    const regimen = parseRegimen({ type: 'daily', slots: [{ ...slot('a', '19:00'), mealRelation: 'afterMeal' }] });
    expect(regimen?.type === 'daily' && regimen.slots[0].mealRelation).toBe('afterMeal');
  });

  it.each([
    ['not an object', 'daily'],
    ['an unknown type', { type: 'weekly' }],
    ['a bad interval', { type: 'interval', intervalHours: 5, firstDoseTime: '06:00' }],
    ['a bad time', { type: 'daily', slots: [slot('a', '25:00')] }],
    ['a bad window', { type: 'daily', slots: [{ id: 'w', timing: { kind: 'window', window: 'night' } }] }],
    ['a bad meal', { type: 'daily', slots: [{ ...slot('a', '08:00'), mealRelation: 'tea' }] }],
    ['a bad timing kind', { type: 'daily', slots: [{ id: 'a', timing: { kind: 'later' } }] }],
    ['slots not a list', { type: 'daily', slots: 'x' }],
    ['a bad start date', { type: 'alternateDay', startDate: '2026-02-30', slots: [] }],
    ['a step ending first', { type: 'tapering', slots: [], steps: [{ id: 's', dosage: '1 mg', startDate: '2026-09-07', endDate: '2026-09-01' }] }],
    ['a step without a dosage', { type: 'tapering', slots: [], steps: [{ id: 's', dosage: ' ', startDate: '2026-09-01', endDate: '2026-09-07' }] }],
    ['a step that is not an object', { type: 'tapering', slots: [], steps: [3] }],
  ])('returns null for %s', (_label, value) => {
    expect(parseRegimen(value)).toBeNull();
  });
});

describe('medicineFromRows (plan D10)', () => {
  it('maps a medicine with its history', () => {
    const medicine = medicineFromEmbedded(medicineRow());
    expect(medicine).toMatchObject({ id: MED_ID, name: 'Metformin', mealRelation: 'beforeMeal', stoppedAt: null, form: 'tablet' });
    expect(medicine?.versions).toHaveLength(1);
  });

  it('sorts versions ascending, and maps a stopped medicine with no form', () => {
    const v = (id: string, at: string) => ({ id, effective_from: at, priority: 'low', regimen: { type: 'asNeeded' } });
    const medicine = medicineFromEmbedded(
      medicineRow({ stopped_at: iso(9), form: null, medication_regimen_versions: [v('late', iso(9, 0, 1)), v('early', iso(9))] }),
    );
    expect(medicine?.versions.map((x) => x.id)).toEqual(['early', 'late']);
    expect(medicine?.stoppedAt).toBe(iso(9));
    expect(medicine?.form).toBe('');
  });

  it('synthesises one version from the current rows for legacy data', () => {
    const daily = medicineFromRows(medicineRow(), [{ id: 'e2', kind: 'window', window_name: 'evening' }, { id: 'e1', kind: 'clock', clock_time: '08:00:00' }], [], []);
    expect(daily?.versions).toEqual([
      {
        id: `${MED_ID}-legacy`,
        effectiveFrom: iso(9, 0, -15),
        priority: 'high',
        regimen: {
          type: 'daily',
          slots: [
            { id: 'e1', timing: { kind: 'fixed', time: '08:00' } },
            { id: 'e2', timing: { kind: 'window', window: 'evening' } },
          ],
        },
      },
    ]);
    const interval = medicineFromRows(medicineRow({ regimen_type: 'interval', interval_hours: 6, interval_anchor_time: '06:00:00' }), [], [], []);
    expect(interval?.versions[0].regimen).toEqual({ type: 'interval', intervalHours: 6, firstDoseTime: '06:00' });
    const asNeeded = medicineFromRows(medicineRow({ is_as_needed: true }), [], [], []);
    expect(asNeeded?.versions[0].regimen).toEqual({ type: 'asNeeded' });
    const alternate = medicineFromRows(medicineRow({ regimen_type: 'alternate_day' }), [{ id: 'e1', kind: 'clock', clock_time: '08:00' }], [], []);
    expect(alternate?.versions[0].regimen).toMatchObject({ type: 'alternateDay', startDate: '2026-09-01' });
    const taper = medicineFromRows(
      medicineRow({ regimen_type: 'tapering' }),
      [{ id: 'e1', kind: 'clock', clock_time: '08:00' }],
      [
        { id: 's2', dosage: '20 mg', starts_on: '2026-09-08', ends_on: '2026-09-14', step_index: 1 },
        { id: 's1', dosage: '40 mg', starts_on: '2026-09-01', ends_on: '2026-09-07', step_index: 0 },
      ],
      [],
    );
    expect(taper?.versions[0].regimen).toMatchObject({ type: 'tapering', steps: [{ id: 's1' }, { id: 's2' }] });
  });

  it.each([
    ['not a row', null],
    ['a missing name', medicineRow({ name: '' })],
    ['an unknown meal', medicineRow({ meal_requirement: 'tea' })],
    ['a bad created_at', medicineRow({ created_at: 'x' })],
    ['a bad version', medicineRow({ medication_regimen_versions: [{ id: 'v', effective_from: iso(9), priority: 'high', regimen: { type: '?' } }] })],
    ['children missing', medicineRow({ regimen_steps: undefined })],
  ])('returns null for %s', (_label, row) => {
    expect(medicineFromEmbedded(row)).toBeNull();
  });

  it('returns null for legacy rows it cannot rebuild', () => {
    expect(medicineFromRows(medicineRow({ regimen_type: 'interval', interval_hours: 5 }), [], [], [])).toBeNull();
    expect(medicineFromRows(medicineRow(), [{ id: 'e', kind: 'clock', clock_time: 'noon' }], [], [])).toBeNull();
    expect(medicineFromRows(medicineRow({ regimen_type: 'tapering' }), [], [{ id: 's' }], [])).toBeNull();
    expect(medicineFromRows(medicineRow({ regimen_type: 'weekly' }), [], [], [])).toBeNull();
  });
});
