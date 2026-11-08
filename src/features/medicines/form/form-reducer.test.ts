import { emptyDraft } from '@/domain/medicine-draft';
import { MESSAGES, type ValidationContext } from '@/domain/medicine-validation';

import { formReducer, initialFormState, type FormState } from './form-reducer';

const today = new Date(2026, 8, 16, 10);
const ctx: ValidationContext = { mode: 'add', existing: [] };

function filled(): FormState {
  const start = initialFormState(emptyDraft(today));
  return [
    { type: 'setField', field: 'name', value: 'Losartan' },
    { type: 'setField', field: 'dosage', value: '50 mg' },
    { type: 'setField', field: 'mealRelation', value: 'none' },
  ].reduce(
    (state, action) => formReducer(state, action as Parameters<typeof formReducer>[1]),
    start,
  );
}

describe('formReducer', () => {
  it('blocks Next while there are errors', () => {
    const state = formReducer(initialFormState(emptyDraft(today)), { type: 'next', ctx });
    expect(state.step).toBe(1);
    expect(Object.keys(state.errors)).toEqual(['name', 'dosage', 'meal']);
    expect(state.isDirty).toBe(false);
    const typed = formReducer(state, { type: 'setField', field: 'name', value: 'L' });
    expect(typed.errors.name).toBeUndefined();
    expect(typed.errors.dosage).toBe(MESSAGES.dosageEmpty);
  });

  it('advances when valid and Back keeps the values', () => {
    const second = formReducer(filled(), { type: 'next', ctx });
    expect(second.step).toBe(2);
    expect(second.direction).toBe('forward');
    const back = formReducer(second, { type: 'back' });
    expect(back.step).toBe(1);
    expect(back.direction).toBe('back');
    expect(back.draft.name).toBe('Losartan');
    expect(formReducer(back, { type: 'back' })).toBe(back);
    const third = formReducer(formReducer(second, { type: 'next', ctx }), { type: 'next', ctx });
    expect(third.step).toBe(3);
  });

  it('adds, edits and removes times without mutating', () => {
    const start = filled();
    const added = formReducer(start, { type: 'addTime' });
    expect(start.draft.times).toHaveLength(1);
    expect(added.draft.times.map((t) => t.text)).toEqual(['8:00 am', '12:00 pm']);
    const key = added.draft.times[1].key;
    const edited = formReducer(added, { type: 'setTime', key, text: '9pm' });
    expect(added.draft.times[1].text).toBe('12:00 pm');
    expect(edited.draft.times[1].text).toBe('9pm');
    const removed = formReducer(edited, { type: 'removeTime', key });
    expect(removed.draft.times).toHaveLength(1);
  });

  it('toggles windows and edits taper steps immutably', () => {
    const start = filled();
    const on = formReducer(start, { type: 'toggleWindow', window: 'morning' });
    expect(on.draft.windows).toEqual(['morning']);
    expect(formReducer(on, { type: 'toggleWindow', window: 'morning' }).draft.windows).toEqual([]);
    expect(start.draft.windows).toEqual([]);
    const two = formReducer(start, { type: 'addStep' });
    const key = two.draft.steps[1].key;
    const set = formReducer(two, { type: 'setStepField', key, field: 'dosage', value: '20 mg' });
    expect(set.draft.steps[1].dosage).toBe('20 mg');
    expect(two.draft.steps[1].dosage).toBe('');
    expect(formReducer(set, { type: 'removeStep', key }).draft.steps).toHaveLength(1);
  });

  it('tracks dirty state, loads drafts clean, and sets errors', () => {
    expect(filled().isDirty).toBe(true);
    const loaded = formReducer(filled(), { type: 'load', draft: emptyDraft(today) });
    expect(loaded.isDirty).toBe(false);
    expect(loaded.step).toBe(1);
    const errors = formReducer(loaded, { type: 'setErrors', errors: { name: 'x' } });
    expect(errors.errors).toEqual({ name: 'x' });
  });
});
