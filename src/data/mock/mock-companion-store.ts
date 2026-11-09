import type { Notice, Pairing, PersonView } from '../companion-types';

/** Everything the mock companion backend holds. Replaced as a whole on each write. */
export interface CompanionStoreData {
  /** The signed-in mock user's pairings in every role. */
  pairings: Pairing[];
  /** What a companion sees, keyed by the pairing id in `pairings` (role companion). */
  people: Readonly<Record<string, Omit<PersonView, 'pairingId'>>>;
  notices: Notice[];
  /** Requests sent in this session (the mock rate limit). */
  invitesSent: number;
}

export const EMPTY_COMPANIONS: CompanionStoreData = { pairings: [], people: {}, notices: [], invitesSent: 0 };

/** Shared in-memory companion state; immutable updates, one notification per write. */
export class MockCompanionStore {
  private data: CompanionStoreData;
  private listeners: ReadonlySet<() => void> = new Set();

  constructor(initial: CompanionStoreData) {
    this.data = initial;
  }

  get(): CompanionStoreData {
    return this.data;
  }

  update(fn: (data: CompanionStoreData) => CompanionStoreData): void {
    this.data = fn(this.data);
    this.notify();
  }

  replace(data: CompanionStoreData): void {
    this.data = data;
    this.notify();
  }

  /** When the mock user's companion has been alerted from (D12), or undefined for none. */
  companionActiveSince(): Date | undefined {
    const live = this.data.pairings.find((p) => p.role === 'primary' && p.status === 'active');
    return live?.isCounterpartActive ? (live.activeSince ?? undefined) : undefined;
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
