export type Priority = 'low' | 'medium' | 'high';
export type MealRelation = 'beforeMeal' | 'afterMeal' | 'none';
export type RegimenType = 'daily' | 'alternateDay' | 'tapering' | 'interval' | 'asNeeded';
export type PeriodOfDay = 'morning' | 'afternoon' | 'evening';

export interface Profile {
  id: string;
  displayName: string;
}

/**
 * A medicine as it applies on one day (the per-day resolved view used by DoseView):
 * for a reducing dose `dosage` is that day's step, and `priority` comes from the regimen version.
 */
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
  /** A late confirmation is possible only from this time, because a guard is running (D14). */
  lateOpensAt?: Date;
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

export type Result<T, C extends string = DoseErrorCode> =
  | { ok: true; data: T }
  | { ok: false; error: { code: C; message: string } };

// ---- Stored medicines (iteration 2) ----

/** "yyyy-mm-dd", local. */
export type DayKey = string;
export type IntervalHours = 4 | 6 | 8;

export interface TimingSlot {
  id: string;
  timing: DoseTiming;
  /** Overrides the medicine's meal relation for this time. */
  mealRelation?: MealRelation;
}

/** One stage of a reducing dose. `endDate` is inclusive. */
export interface TaperStep {
  id: string;
  dosage: string;
  startDate: DayKey;
  endDate: DayKey;
}

export type Regimen =
  | { type: 'daily'; slots: TimingSlot[] }
  | { type: 'alternateDay'; startDate: DayKey; slots: TimingSlot[] }
  | { type: 'tapering'; steps: TaperStep[]; slots: TimingSlot[] }
  | { type: 'interval'; intervalHours: IntervalHours; /** "HH:mm" */ firstDoseTime: string }
  | { type: 'asNeeded' };

/** Regimen and priority from `effectiveFrom` on. Versions are never deleted. */
export interface RegimenVersion {
  id: string;
  /** ISO timestamp. */
  effectiveFrom: string;
  priority: Priority;
  regimen: Regimen;
}

export interface Medicine {
  id: string;
  accountId: string;
  name: string;
  /** Usual amount for one dose, e.g. "500 mg". */
  dosage: string;
  form: string;
  /** Display only (FR-15a). */
  mealRelation: MealRelation;
  /** ISO timestamp. */
  createdAt: string;
  /** ISO timestamp, or null while the medicine is taken. */
  stoppedAt: string | null;
  /** Ascending `effectiveFrom`, never empty. */
  versions: RegimenVersion[];
}

export interface MedicineInput {
  name: string;
  dosage: string;
  form: string;
  mealRelation: MealRelation;
  priority: Priority;
  regimen: Regimen;
}

export type MedicineErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'ALREADY_STOPPED' | 'NOT_STOPPED';

export interface SaveOutcome {
  medicine: Medicine;
  /** The new regimen starts tomorrow because today's doses have begun (D4). */
  changesStartTomorrow: boolean;
  nextDoseAt: Date | null;
}
