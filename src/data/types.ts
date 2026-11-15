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

/**
 * The eight dose card states from mockup 175. "As needed" is not a dose state: those intakes
 * have their own types (as-needed-types.ts, it-9).
 */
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
  /** Confirming late now would tell a companion (it-4 D12). Never assumed: absent means no. */
  companionWillHearLate?: boolean;
  /**
   * Set while this dose's confirm or skip is only on this phone, waiting to reach Medify
   * (it-11 D9). The state above already shows it as logged or skipped; the screen must say
   * "waiting to sync", never "saved".
   */
  pendingSync?: PendingSync;
}

/** A confirm or skip queued on this phone (it-11). */
export interface PendingSync {
  action: 'confirm' | 'skip';
  /** The tap. */
  at: Date;
  /** False once a send was tried: Undo then has to wait for the answer (it-11 D7). */
  canUndo: boolean;
}

export interface DayDoses {
  date: Date;
  profile: Profile;
  doses: DoseView[];
  /**
   * Set when the list was built from the copy saved on this phone because Medify could not be
   * reached (it-11 D9): when that copy was read. States are worked out on the phone.
   */
  savedAt?: Date;
}

export type DoseErrorCode =
  | 'ALREADY_RECORDED'
  | 'GUARD_ACTIVE'
  | 'NOT_OPEN_YET'
  | 'LATE_WINDOW_CLOSED'
  | 'UNDO_EXPIRED'
  | 'NOT_FOUND'
  /** The server could not be reached (D12). For a write, the outcome is unknown. */
  | 'NETWORK'
  /** The session has ended (D12). */
  | 'SIGNED_OUT'
  /**
   * The write succeeded but its result could not be read back. Never offer a retry: close the
   * dialog and say so (review round 2).
   */
  | 'RECORDED_NOT_REFRESHED'
  /**
   * Kept on this phone and waiting to reach Medify, but the dose could not be shown (it-11).
   * Like RECORDED_NOT_REFRESHED: close the dialog, never offer a retry.
   */
  | 'SAVED_ON_PHONE'
  /** Undo of a confirmation that is still being sent: wait for the answer (it-11 D7). */
  | 'SYNC_PENDING';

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
  /**
   * Set by Start again to the stop time it ended (D16). A no-event dose before the restart is
   * still shown when its grace ended before the stop: it was missed, not skipped by the stop.
   */
  resumedAfterStopAt?: string;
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

export type MedicineErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'ALREADY_STOPPED'
  | 'NOT_STOPPED'
  | 'NETWORK'
  | 'SIGNED_OUT'
  /**
   * Saved (or stopped / started) on the server, but the answer could not be read back. The
   * form or dialog must close and never become submittable again: a second create would add a
   * duplicate medicine (review round 2).
   */
  | 'SAVED_NOT_REFRESHED';

export interface SaveOutcome {
  medicine: Medicine;
  /** The new regimen starts tomorrow because today's doses have begun (D4). */
  changesStartTomorrow: boolean;
  nextDoseAt: Date | null;
}
