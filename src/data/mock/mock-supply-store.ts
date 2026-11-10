import { consume, EMPTY_LEDGER, recount, restore, type SupplyLedger } from '@/domain/supply';
import { DEFAULT_THRESHOLD } from '@/domain/supply-copy';

/** Everything the mock supply backend holds, keyed by medication id. Replaced on each write. */
export interface SupplyStoreData {
  ledgers: Readonly<Record<string, SupplyLedger>>;
  thresholds: Readonly<Record<string, number>>;
  /** When each medicine was last counted (FR-38); absent for fixtures with no date. */
  countedAt: Readonly<Record<string, Date>>;
}

export const EMPTY_SUPPLY: SupplyStoreData = { ledgers: {}, thresholds: {}, countedAt: {} };

/** Shared in-memory supply state (it-5 D9). Immutable updates, one notification per write. */
export class MockSupplyStore {
  private data: SupplyStoreData;
  private listeners: ReadonlySet<() => void> = new Set();

  constructor(initial: SupplyStoreData) {
    this.data = initial;
  }

  get(): SupplyStoreData {
    return this.data;
  }

  ledger(medicationId: string): SupplyLedger {
    return this.data.ledgers[medicationId] ?? EMPTY_LEDGER;
  }

  threshold(medicationId: string): number {
    return this.data.thresholds[medicationId] ?? DEFAULT_THRESHOLD;
  }

  countedAt(medicationId: string): Date | null {
    return this.data.countedAt[medicationId] ?? null;
  }

  replace(data: SupplyStoreData): void {
    this.data = data;
    this.notify();
  }

  /** A confirmed dose (D2): takes one, or nothing at 0. */
  consume(medicationId: string, doseId: string): void {
    this.setLedger(medicationId, consume(this.ledger(medicationId), doseId));
  }

  /** An Undo (D2): gives back exactly what that dose took. */
  restore(medicationId: string, doseId: string): void {
    this.setLedger(medicationId, restore(this.ledger(medicationId), doseId));
  }

  /** A new absolute count, dated `at` (FR-38). */
  recount(medicationId: string, count: number, at: Date): void {
    this.data = {
      ...this.data,
      ledgers: { ...this.data.ledgers, [medicationId]: recount(this.ledger(medicationId), count) },
      countedAt: { ...this.data.countedAt, [medicationId]: at },
    };
    this.notify();
  }

  setThreshold(medicationId: string, days: number): void {
    this.data = { ...this.data, thresholds: { ...this.data.thresholds, [medicationId]: days } };
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners = new Set([...this.listeners, listener]);
    return () => {
      this.listeners = new Set([...this.listeners].filter((l) => l !== listener));
    };
  }

  private setLedger(medicationId: string, next: SupplyLedger): void {
    if (next === this.ledger(medicationId) && medicationId in this.data.ledgers) return;
    this.data = { ...this.data, ledgers: { ...this.data.ledgers, [medicationId]: next } };
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}
