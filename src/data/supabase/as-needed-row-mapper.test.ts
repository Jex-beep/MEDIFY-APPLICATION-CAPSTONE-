import { asNeededDayFromPayload, intakeFromResult, isWithdrawnIntake } from './as-needed-row-mapper';
import { asNeededMedicineRow, asNeededPayload, INTAKE_ID } from './as-needed-test-helpers';
import { iso, MED_ID } from './test-helpers';

describe('asNeededDayFromPayload (it-9 D5)', () => {
  it('maps a full payload, newest intake first as the server sent it', () => {
    const day = asNeededDayFromPayload(asNeededPayload());
    expect(day).toEqual({
      recentMinutes: 60,
      medicines: [
        {
          medicationId: MED_ID,
          name: 'Paracetamol',
          dosage: '500 mg',
          form: 'tablet',
          mealRelation: 'none',
          lastTakenAt: new Date(iso(7, 40)),
          todayIntakes: [
            { id: INTAKE_ID, medicationId: MED_ID, takenAt: new Date(iso(7, 40)), undoUntil: new Date(iso(9, 40)) },
          ],
        },
      ],
    });
  });

  it('maps a medicine with nothing recorded, a null form and a meal instruction', () => {
    const row = asNeededMedicineRow({ last_taken_at: null, intakes: [], form: null, meal_requirement: 'after_meal' });
    expect(asNeededDayFromPayload(asNeededPayload({ medicines: [row] }))?.medicines[0]).toMatchObject({
      lastTakenAt: null, todayIntakes: [], form: '', mealRelation: 'afterMeal',
    });
    expect(asNeededDayFromPayload(asNeededPayload({ medicines: [], recent_minutes: 0 }))).toEqual({
      medicines: [], recentMinutes: 0,
    });
  });

  it.each<[string, unknown]>([
    ['not an object', [asNeededPayload()]],
    ['no medicines array', asNeededPayload({ medicines: null })],
    ['a negative window', asNeededPayload({ recent_minutes: -1 })],
    ['a missing window', asNeededPayload({ recent_minutes: undefined })],
    ['a fractional window', asNeededPayload({ recent_minutes: 1.5 })],
    ['a medicine without a name', asNeededPayload({ medicines: [asNeededMedicineRow({ name: '' })] })],
    ['an unknown meal value', asNeededPayload({ medicines: [asNeededMedicineRow({ meal_requirement: 'x' })] })],
    ['a bad last time', asNeededPayload({ medicines: [asNeededMedicineRow({ last_taken_at: 'soon' })] })],
    ['intakes that are not a list', asNeededPayload({ medicines: [asNeededMedicineRow({ intakes: {} })] })],
    ['an intake without an Undo time', asNeededPayload({ medicines: [asNeededMedicineRow({ intakes: [{ id: INTAKE_ID, taken_at: iso(7, 40) }] })] })],
    ['an intake with a bad id', asNeededPayload({ medicines: [asNeededMedicineRow({ intakes: [{ id: 'x', taken_at: iso(7, 40), undo_until: iso(9, 40) }] })] })],
    ['one good and one bad medicine', asNeededPayload({ medicines: [asNeededMedicineRow(), { name: 'x' }] })],
  ])('rejects the whole payload for %s', (_label, payload) => {
    expect(asNeededDayFromPayload(payload)).toBeNull();
  });
});

describe('intakeFromResult', () => {
  it('maps the record result', () => {
    expect(
      intakeFromResult({ id: INTAKE_ID, medication_id: MED_ID, taken_at: iso(14, 5), undo_until: iso(16, 5), replayed: false }),
    ).toEqual({ id: INTAKE_ID, medicationId: MED_ID, takenAt: new Date(iso(14, 5)), undoUntil: new Date(iso(16, 5)) });
  });

  it('is null for anything malformed', () => {
    expect(intakeFromResult(null)).toBeNull();
    expect(intakeFromResult({ id: INTAKE_ID, medication_id: MED_ID, taken_at: iso(14, 5) })).toBeNull();
    expect(intakeFromResult({ id: 'nope', medication_id: MED_ID, taken_at: iso(14, 5), undo_until: iso(16, 5) })).toBeNull();
  });
});

describe('isWithdrawnIntake', () => {
  it('is true only for a row that carries a withdrawal time', () => {
    expect(isWithdrawnIntake({ id: INTAKE_ID, withdrawn_at: iso(14, 6) })).toBe(true);
    expect(isWithdrawnIntake({ id: INTAKE_ID, withdrawn_at: null })).toBe(false);
    expect(isWithdrawnIntake({ id: INTAKE_ID, withdrawn_at: 'x' })).toBe(false);
    expect(isWithdrawnIntake(null)).toBe(false);
  });
});
