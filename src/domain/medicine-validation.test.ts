import type { MedicineInput } from '@/data/types';
import { at, fixed } from '@/data/mock/test-helpers';

import { emptyDraft, type MedicineDraft } from './medicine-draft';
import {
  duplicateFor,
  findDuplicate,
  MESSAGES,
  summaryMessage,
  validateDraftStep,
  validateMedicineInput,
  type ValidationContext,
} from './medicine-validation';

const today = at(10);
const add: ValidationContext = {
  mode: 'add',
  existing: [{ id: 'm1', name: 'Metformin', dosage: '500 mg', isActive: true }],
};
const STEP_DAYS = 'Step 1: enter a number of days from 1 to 90.';

function draft(overrides: Partial<MedicineDraft> = {}): MedicineDraft {
  return {
    ...emptyDraft(today),
    name: 'Losartan',
    dosage: '50 mg',
    mealRelation: 'none',
    ...overrides,
  };
}

describe('validateDraftStep: details', () => {
  it('reports empty fields with the exact messages', () => {
    const errors = validateDraftStep(emptyDraft(today), 1, add);
    expect(errors).toEqual({
      name: MESSAGES.nameEmpty,
      dosage: MESSAGES.dosageEmpty,
      meal: MESSAGES.meal,
    });
    expect(summaryMessage(errors)).toBe('Please fix 3 things on this page.');
    expect(summaryMessage({ name: 'x' })).toBe('Please fix 1 thing on this page.');
  });

  it('checks lengths and the number in the amount', () => {
    const errors = validateDraftStep(
      draft({ name: 'x'.repeat(81), dosage: 'one tablet', form: 'y'.repeat(31) }),
      1,
      add,
    );
    expect(errors).toEqual({
      name: MESSAGES.nameLong,
      dosage: MESSAGES.dosageNoNumber,
      form: MESSAGES.formLong,
    });
    const long = validateDraftStep(draft({ dosage: `1${'0'.repeat(40)}` }), 1, add);
    expect(long.dosage).toBe(MESSAGES.dosageLong);
  });

  it('blocks a duplicate name in add mode until ticked', () => {
    expect(validateDraftStep(draft({ name: ' metformin ' }), 1, add).duplicate).toBe(
      MESSAGES.duplicate,
    );
    const ticked = draft({ name: 'metformin', isSeparatePrescription: true });
    expect(validateDraftStep(ticked, 1, add)).toEqual({});
    const editSelf = { ...add, mode: 'edit' as const, currentId: 'm1', originalName: 'Metformin' };
    expect(validateDraftStep(draft({ name: 'Metformin' }), 1, editSelf)).toEqual({});
    expect(findDuplicate('', add.existing)).toBeUndefined();
    expect(findDuplicate('metformin', [{ ...add.existing[0], isActive: false }])).toBeUndefined();
  });
});

describe('rename collision in edit mode (it-2 (h))', () => {
  const existing = [
    { id: 'm1', name: 'Metformin', dosage: '500 mg', isActive: true },
    { id: 'm2', name: 'Amlodipine', dosage: '5 mg', isActive: true },
  ];
  const edit: ValidationContext = { mode: 'edit', existing, currentId: 'm2', originalName: 'Amlodipine' };

  it('warns when renaming to another active medicine, until ticked', () => {
    expect(validateDraftStep(draft({ name: 'metformin' }), 1, edit).duplicate).toBe(MESSAGES.duplicate);
    expect(duplicateFor('Metformin', edit)?.id).toBe('m1');
    const ticked = draft({ name: 'Metformin', isSeparatePrescription: true });
    expect(validateDraftStep(ticked, 1, edit)).toEqual({});
  });

  it('never counts the medicine being edited, and ignores an unchanged name', () => {
    expect(duplicateFor(' amlodipine ', edit)).toBeUndefined();
    const twin = { ...edit, existing: [...existing, { id: 'm3', name: 'Amlodipine', dosage: '10 mg', isActive: true }] };
    expect(duplicateFor('Amlodipine', twin)).toBeUndefined();
    expect(findDuplicate('Amlodipine', twin.existing, 'm2')?.id).toBe('m3');
  });
});

describe('validateDraftStep: schedule', () => {
  it('checks times', () => {
    expect(validateDraftStep(draft({ times: [] }), 2, add)).toEqual({ times: MESSAGES.timesNone });
    const nine = Array.from({ length: 9 }, (_, i) => ({ key: `k${i}`, text: `${i + 1}:00` }));
    expect(validateDraftStep(draft({ times: nine }), 2, add)).toEqual({
      times: MESSAGES.timesMany,
    });
    const times = [
      { key: 'a', text: '8am' },
      { key: 'b', text: 'soon' },
      { key: 'c', text: '08:00' },
    ];
    expect(validateDraftStep(draft({ times }), 2, add)).toEqual({
      'time.1': MESSAGES.timeInvalid,
      'time.2': 'You already added 8:00 am.',
    });
  });

  it('checks windows, start dates and the first interval dose', () => {
    expect(validateDraftStep(draft({ timingKind: 'window' }), 2, add)).toEqual({
      windows: MESSAGES.windows,
    });
    const alternate = draft({ frequency: 'alternateDay', startDate: '2026-02-30' });
    expect(validateDraftStep(alternate, 2, add)).toEqual({ startDate: MESSAGES.startDate });
    const interval = draft({ frequency: 'interval', firstDose: '25:00' });
    expect(validateDraftStep(interval, 2, add)).toEqual({ firstDose: MESSAGES.firstDose });
    expect(validateDraftStep(draft({ isAsNeeded: true, times: [] }), 2, add)).toEqual({});
  });

  it('checks taper steps', () => {
    const none = draft({ frequency: 'tapering', steps: [] });
    expect(validateDraftStep(none, 2, add)).toEqual({ steps: MESSAGES.stepsNone });
    const eleven = Array.from({ length: 11 }, (_, i) => ({ key: `s${i}`, dosage: '1 mg', days: '1' }));
    const many = draft({ frequency: 'tapering', steps: eleven });
    expect(validateDraftStep(many, 2, add)).toEqual({ steps: MESSAGES.stepsMany });
    const bad = draft({
      frequency: 'tapering',
      taperStart: 'x',
      steps: [{ key: 's', dosage: '', days: '91' }],
    });
    expect(validateDraftStep(bad, 2, add)).toEqual({
      startDate: MESSAGES.startDate,
      'step.0.dosage': `Step 1: ${MESSAGES.dosageEmpty}`,
      'step.0.days': STEP_DAYS,
    });
  });

  it('requires a priority unless as needed', () => {
    expect(validateDraftStep(draft({ priority: null }), 3, add)).toEqual({
      priority: MESSAGES.priority,
    });
    expect(validateDraftStep(draft({ priority: null, isAsNeeded: true }), 3, add)).toEqual({});
  });
});

describe('validateMedicineInput (server)', () => {
  const ok: MedicineInput = {
    name: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    mealRelation: 'none',
    priority: 'high',
    regimen: { type: 'daily', slots: [fixed('a', '08:00')] },
  };
  const check = (patch: Partial<MedicineInput>) =>
    validateMedicineInput({ ...ok, ...patch }, today);
  const slots = [fixed('a', '08:00')];

  it('accepts a valid medicine', () => {
    expect(check({})).toBeNull();
    expect(check({ regimen: { type: 'asNeeded' } })).toBeNull();
  });

  it('rejects bad plain fields', () => {
    expect(check({ name: ' ' })).toBe(MESSAGES.nameEmpty);
    expect(check({ form: 'x'.repeat(31) })).toBe(MESSAGES.formLong);
    expect(check({ mealRelation: 'later' as never })).toBe(MESSAGES.meal);
    expect(check({ priority: 'urgent' as never })).toBe(MESSAGES.priority);
  });

  it('rejects empty, invalid and repeated slots', () => {
    expect(check({ regimen: { type: 'daily', slots: [] } })).toBe(MESSAGES.timesNone);
    const nine = Array.from({ length: 9 }, (_, i) => fixed(`s${i}`, `0${i}:00`));
    expect(check({ regimen: { type: 'daily', slots: nine } })).toBe(MESSAGES.timesMany);
    expect(check({ regimen: { type: 'daily', slots: [fixed('a', '8:00')] } })).toBe(
      MESSAGES.timeInvalid,
    );
    const twice = [fixed('a', '08:00'), fixed('b', '08:00')];
    expect(check({ regimen: { type: 'daily', slots: twice } })).toBe(
      'You already added 8:00 am.',
    );
    const w = { id: 'w', timing: { kind: 'window' as const, window: 'morning' as const } };
    expect(check({ regimen: { type: 'daily', slots: [w, { ...w, id: 'v' }] } })).toBe(
      MESSAGES.windowTwice,
    );
  });

  it('rejects interval 5, bad first doses and bad start dates', () => {
    const five = { type: 'interval' as const, intervalHours: 5 as never, firstDoseTime: '06:00' };
    expect(check({ regimen: five })).toBe(MESSAGES.interval);
    expect(check({ regimen: { type: 'interval', intervalHours: 8, firstDoseTime: '6am' } })).toBe(
      MESSAGES.firstDose,
    );
    expect(check({ regimen: { type: 'alternateDay', startDate: '2028-01-01', slots } })).toBe(
      MESSAGES.startDate,
    );
  });

  it('rejects taper steps that end before they start', () => {
    const step = { id: 's', dosage: '40 mg', startDate: '2026-09-10', endDate: '2026-09-16' };
    const taper = (steps: (typeof step)[]) => check({ regimen: { type: 'tapering', steps, slots } });
    expect(taper([step])).toBeNull();
    expect(taper([])).toBe(MESSAGES.stepsNone);
    expect(taper(Array.from({ length: 11 }, () => step))).toBe(MESSAGES.stepsMany);
    expect(taper([{ ...step, endDate: '2026-09-01' }])).toBe(STEP_DAYS);
    expect(taper([{ ...step, endDate: 'bad' }])).toBe(STEP_DAYS);
    expect(taper([{ ...step, dosage: 'some' }])).toBe(`Step 1: ${MESSAGES.dosageNoNumber}`);
    const next = { ...step, id: 't', startDate: '2026-09-17', endDate: '2026-09-23' };
    expect(taper([step, next])).toBeNull();
    const overlapMessage =
      'Step 2: its dates overlap the step before. Check the dates of each step.';
    expect(taper([step, { ...next, startDate: '2026-09-16' }])).toBe(overlapMessage);
    expect(taper([next, step])).toBe(overlapMessage);
  });
});
