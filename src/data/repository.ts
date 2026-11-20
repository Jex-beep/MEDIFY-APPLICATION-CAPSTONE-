import type { AccountRepository } from './account/account-repository';
import type { AdminRepository } from './admin/admin-repository';
import type { AsNeededDay, AsNeededErrorCode, AsNeededIntake } from './as-needed-types';
import type { MissedReport } from './missed-report-types';
import type {
  CompanionErrorCode,
  CompanionOverview,
  Notice,
  Pairing,
  PersonView,
} from './companion-types';
import type {
  HistoryPage,
  HistoryQuery,
  RecordContext,
  RecordScope,
  RecordSummary,
  TrendBucket,
  TrendSeries,
} from './record-types';
import type { SupplyErrorCode, SupplyItem } from './supply-types';
import type {
  DayDoses,
  DayKey,
  DoseView,
  Medicine,
  MedicineErrorCode,
  MedicineInput,
  Result,
  SaveOutcome,
} from './types';

export interface Clock {
  now(): Date;
}

/**
 * Data access for doses. The mock plays the server: it decides each card's state.
 * A Supabase implementation can replace it later without touching the UI.
 */
export interface DoseRepository {
  getDay(date: Date): Promise<DayDoses>;
  /**
   * The scheduled doses with `from <= scheduledAt < to`, in time order, with their
   * server-decided state (it-10 D1). Read only: used to set the phone's reminders. Throws
   * ReadError; never a partial list.
   */
  listBetween(from: Date, to: Date): Promise<DoseView[]>;
  confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>>;
  skip(doseId: string): Promise<Result<DoseView>>;
  withdraw(doseId: string): Promise<Result<DoseView>>;
  subscribe(listener: () => void): () => void;
}

/**
 * As-needed doses (it-9 D5): medicines with no set times, recorded when taken. They are never
 * dose events, so they never guard, alert or count toward adherence.
 */
export interface AsNeededRepository {
  /** Active as-needed medicines with that day's intakes. Throws ReadError. */
  getDay(date: Date): Promise<AsNeededDay>;
  /**
   * Records an intake now. `requestId` is the intake's id: the same id sent again returns the
   * stored intake and records nothing more, so retrying after NETWORK is safe.
   */
  record(
    medicationId: string,
    opts: { requestId: string; acknowledgeRecent: boolean },
  ): Promise<Result<AsNeededIntake, AsNeededErrorCode>>;
  /** Undo, for two hours after the intake (FR-21a). */
  withdraw(intakeId: string): Promise<Result<null, AsNeededErrorCode>>;
  subscribe(listener: () => void): () => void;
}

/**
 * Data access for medicines (D6). The implementation plays the server: it re-validates every
 * write and decides when a changed regimen starts (D4).
 */
export interface MedicineRepository {
  /** Active medicines by name, then stopped medicines by name. */
  list(): Promise<Medicine[]>;
  get(id: string): Promise<Medicine | null>;
  create(input: MedicineInput): Promise<Result<SaveOutcome, MedicineErrorCode>>;
  update(id: string, input: MedicineInput): Promise<Result<SaveOutcome, MedicineErrorCode>>;
  stop(id: string): Promise<Result<Medicine, MedicineErrorCode>>;
  start(id: string): Promise<Result<Medicine, MedicineErrorCode>>;
  /** Whether saving this edit now would start the new times tomorrow (D4). */
  previewUpdate(id: string, input: MedicineInput): Promise<{ changesStartTomorrow: boolean }>;
  subscribe(listener: () => void): () => void;
}

/** Pairings and the view-only companion reads (it-4 D13). */
export interface CompanionRepository {
  overview(): Promise<CompanionOverview>;
  invite(phone: string): Promise<Result<{ invitedPhone: string }, CompanionErrorCode>>;
  respond(pairingId: string, accept: boolean): Promise<Result<null, CompanionErrorCode>>;
  pause(id: string): Promise<Result<null, CompanionErrorCode>>;
  resume(id: string): Promise<Result<null, CompanionErrorCode>>;
  /** Primary user (or their request): ends it. Companion: steps back. */
  end(pairing: Pairing): Promise<Result<null, CompanionErrorCode>>;
  viewPerson(pairingId: string, day: Date): Promise<Result<PersonView, CompanionErrorCode>>;
  subscribe(listener: () => void): () => void;
}

/** The in-app inbox (it-4 D6). */
export interface NoticeRepository {
  /** Newest 50, newest first. */
  list(): Promise<Notice[]>;
  markRead(ids: readonly string[]): Promise<void>;
  subscribe(listener: () => void): () => void;
}

/** Supply (it-5 D9): counts, refills and the warning threshold. Owner only. */
export interface SupplyRepository {
  /** Active medicines only, sorted for the Supply screen. */
  list(): Promise<SupplyItem[]>;
  /** The count the user has now (absolute). The first count starts tracking. */
  recordCount(medicationId: string, count: number): Promise<Result<SupplyItem, SupplyErrorCode>>;
  setThreshold(medicationId: string, days: number): Promise<Result<SupplyItem, SupplyErrorCode>>;
  subscribe(listener: () => void): () => void;
}

/**
 * Record (it-6 D5): read only. Every read throws ReadError (`accessLost` for a companion whose
 * access ended, `invalid` for a rejected argument). Aggregation happens on the server.
 */
export interface RecordRepository {
  context(scope: RecordScope): Promise<RecordContext>;
  summary(scope: RecordScope, from: DayKey, to: DayKey): Promise<RecordSummary>;
  history(scope: RecordScope, query: HistoryQuery): Promise<HistoryPage>;
  /** The signed-in user's own trend only: there is no companion path (D2). */
  trend(from: DayKey, to: DayKey, bucket: TrendBucket): Promise<TrendSeries[]>;
  /**
   * The signed-in user's own weekly missed-dose report for their last complete week (it-14 D4),
   * or null when there is none or nothing in it is still missed. There is no companion path.
   */
  missedReport(): Promise<MissedReport | null>;
  /** Marks the user's own report for that week (a Monday) read; another week is a no-op. */
  markMissedReportRead(weekStart: DayKey): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export interface Repositories {
  /** My Account (it-7). */
  account: AccountRepository;
  /** Administrator screens (it-7); the server refuses everyone else. */
  admin: AdminRepository;
  /** Recording as-needed doses (it-9). */
  asNeeded: AsNeededRepository;
  doses: DoseRepository;
  medicines: MedicineRepository;
  companions: CompanionRepository;
  notices: NoticeRepository;
  supply: SupplyRepository;
  record: RecordRepository;
  clock: Clock;
}
