import type { DoseEvent, Medicine, Profile } from '../types';

/** One as-needed intake (it-9). Kept when withdrawn, as on the server (FR-21a). */
export interface MockIntake {
  /** The request id it was recorded under. */
  id: string;
  medicationId: string;
  /** ISO timestamp. */
  takenAt: string;
  /** The medicine's amount when it was taken. */
  dosage: string;
  /** ISO timestamp, or null while it stands. */
  withdrawnAt: string | null;
}

/** Everything the mock backend holds. Replaced as a whole on each write. */
export interface StoreData {
  baseTime: Date;
  profile: Profile;
  medicines: Medicine[];
  /** Append-only dose events. */
  events: DoseEvent[];
  /** Append-only; a withdrawal replaces the entry with a copy carrying `withdrawnAt`. */
  intakes: readonly MockIntake[];
}

/**
 * Shared in-memory state for the mock repositories, so a medicine change reaches Today at once.
 * Updates are immutable: each one replaces the data and notifies every listener.
 */
export class MockStore {
  private data: StoreData;
  private listeners: ReadonlySet<() => void> = new Set();

  constructor(initial: StoreData) {
    this.data = initial;
  }

  get(): StoreData {
    return this.data;
  }

  update(fn: (data: StoreData) => StoreData): void {
    this.data = fn(this.data);
    this.notify();
  }

  replace(data: StoreData): void {
    this.data = data;
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners = new Set([...this.listeners, listener]);
    return () => {
      this.listeners = new Set([...this.listeners].filter((l) => l !== listener));
    };
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}
