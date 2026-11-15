import type { AccountProfile } from '../auth/auth-repository';

import { readQueueFile, readSavedAccount, readSavedDay, writeSavedAccount } from './offline-codec';
import { STALE_QUEUE_DAYS, type QueueFile, type SavedDay } from './offline-types';
import type { TextStore } from './text-store';

const ACCOUNT_FILE = 'account.json';
const DAY_MS = 86_400_000;
const queueName = (ownerId: string) => `queue-${ownerId}.json`;
const dayName = (ownerId: string) => `day-${ownerId}.json`;
const ownerOfQueue = (name: string) => /^queue-([0-9a-f-]{36})\.json$/i.exec(name)?.[1] ?? null;

async function readOrNull(store: TextStore, name: string): Promise<string | null> {
  try {
    return await store.read(name);
  } catch {
    return null;
  }
}

async function removeAll(store: TextStore, names: readonly string[]): Promise<void> {
  await Promise.allSettled(names.map((name) => store.remove(name)));
}

/**
 * The phone's offline files, one set per account (it-11 D8):
 *  - durable (kept by the system): `queue-<account>.json`, and `account.json` for the account
 *    signed in on this phone (an offline cold start);
 *  - cache (the system may clear it): `day-<account>.json`, the last Today read.
 * Reads never throw; a write failure is passed to the caller.
 */
export class OfflineStore {
  private readonly durable: TextStore;
  private readonly cache: TextStore;

  constructor(durable: TextStore, cache: TextStore) {
    this.durable = durable;
    this.cache = cache;
  }

  async loadQueue(ownerId: string): Promise<QueueFile> {
    return readQueueFile(await readOrNull(this.durable, queueName(ownerId)), ownerId);
  }

  async saveQueue(file: QueueFile): Promise<void> {
    const name = queueName(file.ownerId);
    if (file.items.length === 0 && file.attention.length === 0) {
      await this.durable.remove(name);
      return;
    }
    await this.durable.write(name, JSON.stringify(file));
  }

  async loadDay(ownerId: string, dayKey: string): Promise<SavedDay | null> {
    return readSavedDay(await readOrNull(this.cache, dayName(ownerId)), ownerId, dayKey);
  }

  async saveDay(day: SavedDay): Promise<void> {
    await this.cache.write(dayName(day.ownerId), JSON.stringify(day));
  }

  async loadAccount(): Promise<AccountProfile | null> {
    return readSavedAccount(await readOrNull(this.durable, ACCOUNT_FILE));
  }

  async saveAccount(profile: AccountProfile): Promise<void> {
    await this.durable.write(ACCOUNT_FILE, writeSavedAccount(profile));
  }

  /** Sign-out, switch, deactivation: the saved list and account go; the queue stays. */
  async leave(ownerId: string | null): Promise<void> {
    await removeAll(this.durable, [ACCOUNT_FILE]);
    if (ownerId) await removeAll(this.cache, [dayName(ownerId)]);
  }

  /** A deletion request: nothing of this account stays on the phone. */
  async purge(ownerId: string): Promise<void> {
    await this.leave(ownerId);
    await removeAll(this.durable, [queueName(ownerId)]);
  }

  /**
   * When an account is bound: other accounts' saved lists are deleted (never shown to anyone
   * else), and so is another account's queue whose newest action is too old to be saved.
   */
  async pruneOthers(ownerId: string, nowMs: number): Promise<void> {
    const cached = await this.cache.list().catch(() => [] as string[]);
    await removeAll(this.cache, cached.filter((name) => name.startsWith('day-') && name !== dayName(ownerId)));
    const queues = await this.durable.list().catch(() => [] as string[]);
    const stale: string[] = [];
    for (const name of queues) {
      const other = ownerOfQueue(name);
      if (!other || other === ownerId) continue;
      const file = await this.loadQueue(other);
      const newest = Math.max(0, ...file.items.map((item) => Date.parse(item.actedAt)));
      if (nowMs - newest > STALE_QUEUE_DAYS * DAY_MS) stale.push(name);
    }
    await removeAll(this.durable, stale);
  }
}
