import { router } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

import { repositories } from '@/data';
import type { Medicine } from '@/data/types';
import { draftFromMedicine, emptyDraft, inputFromDraft } from '@/domain/medicine-draft';
import {
  summaryMessage,
  validateDraftStep,
  type FieldErrors,
  type ValidationContext,
} from '@/domain/medicine-validation';

import { SAVED_NOT_REFRESHED_NOTICE } from '../medicine-copy';

import { formReducer, initialFormState, type FormAction, type FormState } from './form-reducer';

export type FormMode = { kind: 'add' } | { kind: 'edit'; id: string };
export type LoadStatus = 'loading' | 'ready' | 'notFound' | 'error';

const SAVE_ERROR = 'Something went wrong and your medicine was not saved. Please try again.';
const LIST_ERROR =
  'We could not check your list for this medicine. Check your connection and try again.';

/** Something the form can move focus to after a failed Next. */
type Focusable = HostInstance & { focus?: () => void };

export interface UseMedicineFormResult {
  status: LoadStatus;
  state: FormState;
  dispatch: (action: FormAction) => void;
  /** The medicine being edited, as stored (for its name in the title). */
  original: Medicine | null;
  ctx: ValidationContext;
  today: Date;
  changesStartTomorrow: boolean;
  isBusy: boolean;
  submitError: string | null;
  /** Add mode: the list could not be loaded, so the duplicate-name check could not run. */
  listError: string | null;
  next(): Promise<void>;
  submit(): Promise<void>;
  fieldRef(key: string): (node: Focusable | null) => void;
}

/** Leaves the form for the list (pops back to it, or replaces this screen if it is not there). */
export function leaveForm(params?: { notice: string; id?: string }): void {
  router.dismissTo(params ? { pathname: '/medicines', params } : '/medicines');
}

/** Loads (edit), validates per step, previews D4, and saves the add / edit form. */
export function useMedicineForm(mode: FormMode): UseMedicineFormResult {
  const { medicines: repo, clock } = repositories;
  const [today] = useState(() => clock.now());
  const [state, dispatch] = useReducer(formReducer, emptyDraft(today), initialFormState);
  const [status, setStatus] = useState<LoadStatus>(mode.kind === 'add' ? 'ready' : 'loading');
  const [original, setOriginal] = useState<Medicine | null>(null);
  const [existing, setExisting] = useState<Medicine[]>([]);
  // False until the list has loaded; the duplicate-name check needs it (D8).
  const [isListKnown, setIsListKnown] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [changesStartTomorrow, setChangesStartTomorrow] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fields = useRef(new Map<string, Focusable>());
  const isSubmitting = useRef(false);
  const isSaved = useRef(false);
  const editId = mode.kind === 'edit' ? mode.id : null;

  useEffect(() => {
    let isStale = false;
    const load = async () => {
      try {
        const [list, medicine] = await Promise.all([
          repo.list(),
          editId !== null ? repo.get(editId) : Promise.resolve(null),
        ]);
        if (isStale) return;
        setExisting(list);
        setIsListKnown(true);
        if (editId === null) return;
        if (!medicine) return setStatus('notFound');
        setOriginal(medicine);
        dispatch({ type: 'load', draft: draftFromMedicine(medicine, clock.now()) });
        setStatus('ready');
      } catch {
        if (!isStale && editId !== null) setStatus('error');
      }
    };
    load();
    return () => {
      isStale = true;
    };
  }, [repo, clock, editId]);

  // On reaching "If you miss it" in edit mode, ask whether the change would start tomorrow.
  const { step, draft } = state;
  useEffect(() => {
    if (editId === null || step !== 3) return;
    let isStale = false;
    repo
      .previewUpdate(editId, inputFromDraft(draft))
      .then((preview) => {
        if (!isStale) setChangesStartTomorrow(preview.changesStartTomorrow);
      })
      .catch(() => {
        if (!isStale) setChangesStartTomorrow(false);
      });
    return () => {
      isStale = true;
    };
  }, [repo, editId, step, draft]);

  const contextFor = (list: readonly Medicine[]): ValidationContext => ({
    mode: mode.kind,
    currentId: editId ?? undefined,
    originalName: original?.name,
    existing: list.map((m) => ({
      id: m.id,
      name: m.name,
      dosage: m.dosage,
      isActive: m.stoppedAt === null,
    })),
  });
  const ctx = contextFor(existing);

  /** Add mode: the context with a known list, retrying the load once; null if it fails. */
  const checkedContext = async (): Promise<ValidationContext | null> => {
    if (mode.kind !== 'add' || isListKnown) return ctx;
    try {
      const list = await repo.list();
      setExisting(list);
      setIsListKnown(true);
      return contextFor(list);
    } catch {
      return null;
    }
  };

  const reportErrors = (errors: FieldErrors) => {
    const first = Object.keys(errors)
      .map((key) => fields.current.get(key))
      .find((node) => node !== undefined);
    first?.focus?.();
    // react-native-web has no sendAccessibilityEvent; focus() above covers web.
    if (first && typeof AccessibilityInfo.sendAccessibilityEvent === 'function') {
      AccessibilityInfo.sendAccessibilityEvent(first, 'focus');
    }
    AccessibilityInfo.announceForAccessibility(summaryMessage(errors));
  };

  const next = async () => {
    const current = step === 1 ? await checkedContext() : ctx;
    if (!current) {
      setListError(LIST_ERROR);
      AccessibilityInfo.announceForAccessibility(LIST_ERROR);
      return;
    }
    setListError(null);
    const errors = validateDraftStep(draft, step, current);
    dispatch({ type: 'next', ctx: current });
    if (Object.keys(errors).length > 0) reportErrors(errors);
  };

  const submit = async () => {
    if (isSubmitting.current) return;
    const errors = validateDraftStep(draft, 3, ctx);
    if (Object.keys(errors).length > 0) {
      dispatch({ type: 'setErrors', errors });
      reportErrors(errors);
      return;
    }
    isSubmitting.current = true;
    setIsBusy(true);
    setSubmitError(null);
    try {
      const input = inputFromDraft(draft);
      const result =
        editId !== null ? await repo.update(editId, input) : await repo.create(input);
      if (!result.ok && result.error.code === 'SAVED_NOT_REFRESHED') {
        // Saved on the server, but the answer was lost. Leave at once and stay locked: a second
        // Save would create a duplicate medicine (review round 2).
        isSaved.current = true;
        AccessibilityInfo.announceForAccessibility(result.error.message);
        leaveForm({ notice: SAVED_NOT_REFRESHED_NOTICE });
        return;
      }
      if (!result.ok) {
        setSubmitError(result.error.message);
        return;
      }
      const notice =
        editId === null
        ? 'added'
        : result.data.changesStartTomorrow
          ? 'updatedTomorrow'
          : 'updated';
      // Fail-safe: stay locked even if dismissTo does not unmount this form (review round 2).
      isSaved.current = true;
      leaveForm({ notice, id: result.data.medicine.id });
    } catch {
      setSubmitError(SAVE_ERROR);
    } finally {
      // Once saved, the form never becomes submittable again.
      if (!isSaved.current) {
        isSubmitting.current = false;
        setIsBusy(false);
      }
    }
  };

  return {
    status,
    state,
    dispatch,
    original,
    ctx,
    today,
    changesStartTomorrow,
    isBusy,
    submitError,
    listError,
    next,
    submit,
    fieldRef: (key) => (node) => {
      if (node) fields.current.set(key, node);
      else fields.current.delete(key);
    },
  };
}
