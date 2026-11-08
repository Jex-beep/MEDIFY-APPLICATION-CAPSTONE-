import type { DoseEvent, Medicine, Profile } from '../types';

/** Everything the mock backend holds. Replaced as a whole on each write. */
export interface StoreData {
  baseTime: Date;
  profile: Profile;
  medicines: Medicine[];
  /** Append-only dose events. */
  events: DoseEvent[];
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
