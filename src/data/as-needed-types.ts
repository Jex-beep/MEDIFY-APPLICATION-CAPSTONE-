import type { MealRelation } from './types';

/** One recorded intake of an as-needed medicine (it-9 D5). Withdrawn ones are never listed. */
export interface AsNeededIntake {
  id: string;
  medicationId: string;
  takenAt: Date;
  /** Undo is offered until this time (two hours after the intake, FR-21a). */
  undoUntil: Date;
}

export interface AsNeededMedicine {
  medicationId: string;
  name: string;
  dosage: string;
  form: string;
  mealRelation: MealRelation;
  /** The newest intake on any day, or null when nothing was ever recorded. */
  lastTakenAt: Date | null;
  /** Today's intakes, newest first; withdrawn ones are never listed. */
  todayIntakes: readonly AsNeededIntake[];
}

export interface AsNeededDay {
  medicines: readonly AsNeededMedicine[];
  /** Recording again within this many minutes asks once more. 0 turns the question off. */
  recentMinutes: number;
}

export type AsNeededErrorCode =
  | 'NOT_FOUND'
  | 'STOPPED'
  /** The medicine has set times now (or is not as-needed yet). Nothing was recorded. */
  | 'NOT_AS_NEEDED'
  /** Recorded a short while ago: show the last time and ask again. Nothing was recorded. */
  | 'RECENT_INTAKE'
  | 'UNDO_EXPIRED'
  /** The server could not be reached. For a record, retrying with the same request id is safe. */
  | 'NETWORK'
  | 'SIGNED_OUT'
  /** Recorded on the server, but the answer could not be read. Never offer a retry. */
  | 'RECORDED_NOT_REFRESHED';
