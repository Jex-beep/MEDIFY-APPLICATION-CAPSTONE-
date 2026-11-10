/** Supply (it-5 D9). One unit is one dose. */
export type SupplyState = 'notCounted' | 'ok' | 'low' | 'out' | 'asNeeded';

export interface SupplyItem {
  medicationId: string;
  name: string;
  dosage: string;
  form: string;
  isAsNeeded: boolean;
  /** null while not counted. */
  remaining: number | null;
  thresholdDays: number;
  dosesPerDay: number | null;
  daysLeft: number | null;
  state: SupplyState;
  lastCountedAt: Date | null;
}

export type SupplyErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'NETWORK'
  | 'SIGNED_OUT'
  | 'SAVED_NOT_REFRESHED'
  /** Anything unrecognised: never presented as "not found". */
  | 'UNKNOWN';
