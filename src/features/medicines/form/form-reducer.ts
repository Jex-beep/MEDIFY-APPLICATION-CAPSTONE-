import type { PeriodOfDay } from '@/data/types';
import type { MedicineDraft } from '@/domain/medicine-draft';
import { timeText } from '@/domain/medicine-draft';
import {
  MAX_STEPS,
  MAX_TIMES,
  validateDraftStep,
  type FieldErrors,
  type FormStep,
  type ValidationContext,
} from '@/domain/medicine-validation';

export type Direction = 'forward' | 'back';

export interface FormState {
  draft: MedicineDraft;
  step: FormStep;
  direction: Direction;
  errors: FieldErrors;
  /** True once the person changed anything (Cancel then asks before leaving). */
  isDirty: boolean;
}

/** Plain draft fields that a single control sets. */
export type ScalarField = Exclude<keyof MedicineDraft, 'times' | 'windows' | 'steps' | 'keySeq'>;

export type FormAction =
  | { type: 'load'; draft: MedicineDraft }
  | { [K in ScalarField]: { type: 'setField'; field: K; value: MedicineDraft[K] } }[ScalarField]
  | { type: 'addTime' }
  | { type: 'removeTime'; key: string }
  | { type: 'setTime'; key: string; text: string }
  | { type: 'toggleWindow'; window: PeriodOfDay }
  | { type: 'addStep' }
  | { type: 'removeStep'; key: string }
  | { type: 'setStepField'; key: string; field: 'dosage' | 'days'; value: string }
  | { type: 'next'; ctx: ValidationContext }
  | { type: 'back' }
  | { type: 'setErrors'; errors: FieldErrors };

/** Which error a field's change clears. */
const ERROR_KEY: Partial<Record<ScalarField, string>> = {
  name: 'name',
  dosage: 'dosage',
  form: 'form',
  mealRelation: 'meal',
  isSeparatePrescription: 'duplicate',
  startDate: 'startDate',
  taperStart: 'startDate',
  firstDose: 'firstDose',
  priority: 'priority',
};

const DEFAULT_NEW_TIME = '12:00';
const DEFAULT_STEP_DAYS = '7';

export function initialFormState(draft: MedicineDraft): FormState {
  return { draft, step: 1, direction: 'forward', errors: {}, isDirty: false };
}

function without(errors: FieldErrors, match: (key: string) => boolean): FieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([key]) => !match(key)));
}

function edit(state: FormState, draft: MedicineDraft, clears: (key: string) => boolean): FormState {
  return { ...state, draft, isDirty: true, errors: without(state.errors, clears) };
}

const isTimeError = (key: string) => key === 'times' || key.startsWith('time.');
const isStepError = (key: string) => key === 'steps' || key.startsWith('step.');

function changeDraft(state: FormState, action: FormAction): FormState {
  const { draft } = state;
  const nextKey = `k${draft.keySeq}`;
  switch (action.type) {
    case 'setField': {
      const errorKey = ERROR_KEY[action.field];
      return edit(state, { ...draft, [action.field]: action.value }, (k) => k === errorKey);
    }
    case 'addTime':
      if (draft.times.length >= MAX_TIMES) return state;
      return edit(
        state,
        {
          ...draft,
          times: [...draft.times, { key: nextKey, text: timeText(DEFAULT_NEW_TIME) }],
          keySeq: draft.keySeq + 1,
        },
        isTimeError,
      );
    case 'removeTime':
      return edit(
        state,
        { ...draft, times: draft.times.filter((t) => t.key !== action.key) },
        isTimeError,
      );
    case 'setTime': {
      const times = draft.times.map((t) => (t.key === action.key ? { ...t, text: action.text } : t));
      const index = draft.times.findIndex((t) => t.key === action.key);
      return edit(state, { ...draft, times }, (k) => k === `time.${index}` || k === 'times');
    }
    case 'toggleWindow': {
      const windows = draft.windows.includes(action.window)
        ? draft.windows.filter((w) => w !== action.window)
        : [...draft.windows, action.window];
      return edit(state, { ...draft, windows }, (k) => k === 'windows');
    }
    case 'addStep':
      if (draft.steps.length >= MAX_STEPS) return state;
      return edit(
        state,
        {
          ...draft,
          steps: [...draft.steps, { key: nextKey, dosage: '', days: DEFAULT_STEP_DAYS }],
          keySeq: draft.keySeq + 1,
        },
        isStepError,
      );
    case 'removeStep':
      return edit(
        state,
        { ...draft, steps: draft.steps.filter((s) => s.key !== action.key) },
        isStepError,
      );
    case 'setStepField': {
      const steps = draft.steps.map((s) =>
        s.key === action.key ? { ...s, [action.field]: action.value } : s,
      );
      const index = draft.steps.findIndex((s) => s.key === action.key);
      return edit(state, { ...draft, steps }, (k) => k === `step.${index}.${action.field}`);
    }
    default:
      return state;
  }
}

/** Pure form state machine: field edits, list rows, and step changes (Next validates). */
export function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'load':
      return initialFormState(action.draft);
    case 'next': {
      const errors = validateDraftStep(state.draft, state.step, action.ctx);
      if (Object.keys(errors).length > 0) return { ...state, errors };
      if (state.step === 3) return { ...state, errors: {} };
      return { ...state, step: (state.step + 1) as FormStep, direction: 'forward', errors: {} };
    }
    case 'back':
      if (state.step === 1) return state;
      return { ...state, step: (state.step - 1) as FormStep, direction: 'back', errors: {} };
    case 'setErrors':
      return { ...state, errors: action.errors };
    default:
      return changeDraft(state, action);
  }
}
