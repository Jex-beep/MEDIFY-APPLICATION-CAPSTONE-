import type {
  CompanionErrorCode,
  CompanionOverview,
  Notice,
  Pairing,
  PersonView,
} from './companion-types';
import type { SupplyErrorCode, SupplyItem } from './supply-types';
import type {
  DayDoses,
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
  confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>>;
  skip(doseId: string): Promise<Result<DoseView>>;
  withdraw(doseId: string): Promise<Result<DoseView>>;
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

export interface Repositories {
  doses: DoseRepository;
  medicines: MedicineRepository;
  companions: CompanionRepository;
  notices: NoticeRepository;
  supply: SupplyRepository;
  clock: Clock;
}
