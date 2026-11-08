export type Priority = 'low' | 'medium' | 'high';
export type MealRelation = 'beforeMeal' | 'afterMeal' | 'none';
export type RegimenType = 'daily' | 'alternateDay' | 'tapering' | 'interval';
export type PeriodOfDay = 'morning' | 'afternoon' | 'evening';

export interface Profile {
  id: string;
  displayName: string;
}

export interface Medication {
  id: string;
  accountId: string;
  name: string;
  /** e.g. "50 mg" */
  dosage: string;
  /** e.g. "tablet" */
  form: string;
  regimenType: RegimenType;
  priority: Priority;
  mealRelation: MealRelation;
  isAsNeeded: boolean;
  isActive: boolean;
  intervalHours?: 4 | 6 | 8;
}

export type DoseTiming =
  | { kind: 'fixed'; /** "HH:mm" */ time: string }
  | { kind: 'window'; window: PeriodOfDay };

export interface DoseSchedule {
  id: string;
  medicationId: string;
  timing: DoseTiming;
  /** Overrides the medication's meal relation for this dose (e.g. Metformin after the evening meal). */
  mealRelation?: MealRelation;
}

export type DoseEventStatus =
  | 'confirmed'
  | 'confirmedLate'
  | 'skipped'
  | 'notConfirmed'
  | 'withdrawn';

/** Append-only. Undo adds a `withdrawn` event instead of deleting (FR-21a). */
export interface DoseEvent {
  id: string;
  medicationId: string;
  scheduleId: string;
  /** ISO timestamp of the scheduled dose this event belongs to. */
  scheduledFor: string;
  status: DoseEventStatus;
  /** ISO timestamp of when the event was recorded. */
  recordedAt: string;
}

/** The eight dose card states from mockup 175, minus "as needed" (deferred). */
export type DoseCardState =
  | 'notYetOpen'
  | 'due'
  | 'guardBlocked'
  | 'loggedRecently'
  | 'confirmed'
  | 'skipped'
  | 'notConfirmed'
  | 'confirmedLate';

export interface DoseView {
  /** `${scheduleId}@${yyyy-mm-dd}` */
  id: string;
  medication: Medication;
  schedule: DoseSchedule;
  scheduledAt: Date;
  period: PeriodOfDay;
  mealRelation: MealRelation;
  state: DoseCardState;
  opensAt: Date;
  graceEndsAt: Date;
  loggedAt?: Date;
  guardEndsAt?: Date;
  lateDeadline?: Date;
  companionNotifiedAt?: Date;
  blockedByLoggedAt?: Date;
}

export interface DayDoses {
  date: Date;
  profile: Profile;
  doses: DoseView[];
}

export type DoseErrorCode =
  | 'ALREADY_RECORDED'
  | 'GUARD_ACTIVE'
  | 'NOT_OPEN_YET'
  | 'LATE_WINDOW_CLOSED'
  | 'UNDO_EXPIRED'
  | 'NOT_FOUND';

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: DoseErrorCode; message: string } };
