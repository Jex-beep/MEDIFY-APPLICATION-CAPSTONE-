import type { AccountProfile } from '../auth/auth-repository';

import type { OfflineQueue } from './offline-queue';
import type { OfflineStore } from './offline-store';
import type { AttentionItem, QueuedAction } from './offline-types';

/** What the offline banner, badges and sign-out warning read (it-11 Steps 8 to 11). */
export interface OfflineSnapshot {
  /** False on the web and in mock mode: nothing offline is shown there (D10). */
  isSupported: boolean;
  /** The last Today read could not reach Medify. */
  isOffline: boolean;
  /** When the list shown offline was saved; null when online or when nothing was saved. */
  savedAt: Date | null;
  /** This account's actions waiting to sync, oldest first. */
  waiting: readonly QueuedAction[];
  /** Actions the server did not save, until dismissed. */
  attention: readonly AttentionItem[];
}

/** The app's offline layer: status for the screens and the account hooks for auth (D8). */
export interface OfflineHandle {
  snapshot(): OfflineSnapshot;
  subscribe(listener: () => void): () => void;
  /** Send what waits now (the banner's "Try again"). */
  syncNow(): void;
  dismiss(requestId: string): void;
  /** Tries to send first; resolves to how many actions still wait (the sign-out warning). */
  prepareSignOut(): Promise<number>;
  /** An account was entered on this phone: load its queue. */
  bind(accountId: string): Promise<void>;
  /** Sign-out, switch, deactivation: the saved list and account go, the queue stays. */
  leave(): Promise<void>;
  /** A deletion request: everything of the account goes, the queue too. */
  purge(accountId: string): Promise<void>;
  /** The account saved for an offline cold start, if any. */
  savedAccount(): Promise<AccountProfile | null>;
  saveAccount(profile: AccountProfile): Promise<void>;
}

const UNSUPPORTED_SNAPSHOT: OfflineSnapshot = {
  isSupported: false,
  isOffline: false,
  savedAt: null,
  waiting: [],
  attention: [],
};

/** Web and mock mode (D10): nothing is queued, saved or shown. */
export const UNSUPPORTED_OFFLINE: OfflineHandle = {
  snapshot: () => UNSUPPORTED_SNAPSHOT,
  subscribe: () => () => undefined,
  syncNow: () => undefined,
  dismiss: () => undefined,
  prepareSignOut: async () => 0,
  bind: async () => undefined,
  leave: async () => undefined,
  purge: async () => undefined,
  savedAccount: async () => null,
  saveAccount: async () => undefined,
};

/** The phone's offline layer over one queue and one store. */
export class OfflineSync implements OfflineHandle {
  private readonly queue: OfflineQueue;
  private readonly store: OfflineStore;
  private readonly listeners = new Set<() => void>();
  private read: { isOffline: boolean; savedAt: Date | null } = { isOffline: false, savedAt: null };
  private cached: OfflineSnapshot | null = null;

  constructor(queue: OfflineQueue, store: OfflineStore) {
    this.queue = queue;
    this.store = store;
    queue.subscribe(() => this.changed());
  }

  snapshot(): OfflineSnapshot {
    if (!this.cached) {
      const { items, attention } = this.queue.snapshot();
      this.cached = { isSupported: true, ...this.read, waiting: items, attention };
    }
    return this.cached;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called by the dose repository after every Today read. */
  setReadState(isOffline: boolean, savedAt: Date | null): void {
    if (this.read.isOffline === isOffline && this.read.savedAt?.getTime() === savedAt?.getTime()) return;
    this.read = { isOffline, savedAt };
    this.changed();
  }

  syncNow(): void {
    if (this.queue.ownerId) void this.queue.drain();
  }

  dismiss(requestId: string): void {
    this.queue.dismiss(requestId);
  }

  prepareSignOut(): Promise<number> {
    return this.queue.ownerId ? this.queue.prepareSignOut() : Promise.resolve(0);
  }

  bind(accountId: string): Promise<void> {
    return this.queue.bind(accountId);
  }

  async leave(): Promise<void> {
    const ownerId = this.queue.ownerId;
    this.queue.unbind();
    this.setReadState(false, null);
    await this.store.leave(ownerId);
  }

  async purge(accountId: string): Promise<void> {
    await this.queue.purge(accountId);
    this.setReadState(false, null);
    await this.store.purge(accountId);
  }

  savedAccount(): Promise<AccountProfile | null> {
    return this.store.loadAccount();
  }

  async saveAccount(profile: AccountProfile): Promise<void> {
    await this.store.saveAccount(profile).catch(() => undefined);
  }

  private changed(): void {
    this.cached = null;
    this.listeners.forEach((listener) => listener());
  }
}
