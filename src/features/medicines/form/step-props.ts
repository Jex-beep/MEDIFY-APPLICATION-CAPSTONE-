import type { HostInstance } from 'react-native';

import type { MedicineDraft } from '@/domain/medicine-draft';
import type { FieldErrors } from '@/domain/medicine-validation';

import type { FormAction } from './form-reducer';

/** What every form step gets from the form screen. */
export interface StepProps {
  draft: MedicineDraft;
  errors: FieldErrors;
  dispatch: (action: FormAction) => void;
  /** Registers a control so a failed Next can move focus to it. */
  fieldRef: (key: string) => (node: (HostInstance & { focus?: () => void }) | null) => void;
  today: Date;
}
