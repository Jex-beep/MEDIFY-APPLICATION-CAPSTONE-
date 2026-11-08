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

export interface Repositories {
  doses: DoseRepository;
  medicines: MedicineRepository;
  clock: Clock;
}
