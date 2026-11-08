import type { DayDoses, DoseView, Result } from './types';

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

export interface Repositories {
  doses: DoseRepository;
  clock: Clock;
}
