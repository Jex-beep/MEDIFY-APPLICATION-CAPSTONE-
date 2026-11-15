import { newRequestId } from '@/lib/request-id';

import type { DbError } from '../supabase/gateway';

import { MAX_QUEUED_ACTIONS, type QueuedAction } from './offline-types';
import type { EnqueueError, EnqueueInput, QueueDeps, QueueSnapshot, SendResult } from './queue-types';
import { backoffMs, noticeFor, outcomeOf, type SendOutcome } from './replay-policy';

export type { ActionSender, QueueSnapshot, SendResult } from './queue-types';

const EMPTY: QueueSnapshot = { ownerId: null, items: [], attention: [] };
const byTime = (a: QueuedAction, b: QueuedAction) => Date.parse(a.actedAt) - Date.parse(b.actedAt);

/**
 * The phone's queue of confirmations and skips (it-11 D1, D7). One account at a time: only
 * the bound account's file is loaded, and a send for another account is never made (the
 * sender checks the session's user, the server checks p_owner_id). Oldest action first, one
 * at a time; a send that must wait stops the run, so later actions never overtake it.
 */
export class OfflineQueue {
  private snapshotValue: QueueSnapshot = EMPTY;
  private loading: Promise<void> = Promise.resolve();
  private loadedFor: string | null = null;
  private running: Promise<Map<string, SendResult>> | null = null;
  private writes: Promise<void> = Promise.resolve();
  private failures = 0;
  private timer: unknown = null;
  private readonly listeners = new Set<() => void>();
  private readonly deps: Required<Omit<QueueDeps, 'onSaved'>> & Pick<QueueDeps, 'onSaved'>;

  constructor(deps: QueueDeps) {
    this.deps = {
      nowMs: Date.now,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      ...deps,
    };
  }

  snapshot(): QueueSnapshot {
    return this.snapshotValue;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The account whose queue is loaded. */
  get ownerId(): string | null {
    return this.snapshotValue.ownerId;
  }

  /** Loads this account's queue (and drops other accounts' stale files), then tries to send. */
  bind(ownerId: string): Promise<void> {
    if (this.snapshotValue.ownerId === ownerId) return this.loading;
    this.unbind();
    this.set({ ownerId, items: [], attention: [] });
    this.loading = (async () => {
      const file = await this.deps.store.loadQueue(ownerId);
      if (this.ownerId !== ownerId) return;
      this.loadedFor = ownerId;
      this.set({ ownerId, items: [...file.items].sort(byTime), attention: file.attention });
      await this.deps.store.pruneOthers(ownerId, this.deps.nowMs()).catch(() => undefined);
    })();
    void this.loading.then(() => this.kick());
    return this.loading;
  }

  /** Leaving the account: nothing of it stays in memory. Its file stays (D8). */
  unbind(): void {
    this.loadedFor = null;
    this.stopTimer();
    this.failures = 0;
    this.set(EMPTY);
  }

  /** A deletion request: the account's file goes too. */
  async purge(ownerId: string): Promise<void> {
    if (this.ownerId === ownerId) this.unbind();
    await this.writes;
    await this.deps.store.purge(ownerId);
  }

  itemFor(doseId: string): QueuedAction | undefined {
    return this.snapshotValue.items.find((item) => item.doseId === doseId);
  }

  /**
   * Whether the server may be told this phone is up to date (it-11 D6): an account is bound,
   * its file has been read, and nothing waits. Never true while the file is still loading.
   */
  canVouchForSync(): boolean {
    const { ownerId } = this.snapshotValue;
    return ownerId !== null && this.loadedFor === ownerId && this.isEmpty();
  }

  isEmpty(): boolean {
    return this.snapshotValue.items.length === 0;
  }

  async enqueue(input: EnqueueInput): Promise<{ ok: true; item: QueuedAction } | { ok: false; error: EnqueueError }> {
    await this.loading;
    const { ownerId, items } = this.snapshotValue;
    if (!ownerId) return { ok: false, error: 'NO_ACCOUNT' };
    // One action per dose: a second tap on a stale screen never becomes a second record.
    if (this.itemFor(input.doseId)) return { ok: false, error: 'DUPLICATE' };
    if (items.length >= MAX_QUEUED_ACTIONS) return { ok: false, error: 'FULL' };
    const { doseId, action, label } = input;
    const actedAt = input.actedAt.toISOString();
    const item: QueuedAction = { requestId: newRequestId(), ownerId, doseId, action, actedAt, label, attempts: 0, lastAttemptAt: null };
    this.update({ items: [...items, item].sort(byTime) });
    await this.persist();
    return { ok: true, item };
  }

  /** Undo of a waiting action: only one that was never sent (its outcome is then known). */
  async cancel(doseId: string): Promise<'cancelled' | 'sent' | 'none'> {
    const item = this.itemFor(doseId);
    if (!item) return 'none';
    if (item.attempts > 0 || this.running) return 'sent';
    this.update({ items: this.snapshotValue.items.filter((i) => i !== item) });
    await this.persist();
    return 'cancelled';
  }

  dismiss(requestId: string): void {
    this.update({ attention: this.snapshotValue.attention.filter((a) => a.requestId !== requestId) });
    void this.persist();
  }

  /**
   * Try now (a read just succeeded, the app came to the foreground). While a backoff timer
   * runs, its time is kept: a server that answers reads but fails sends is not hammered.
   */
  kick(): void {
    if (!this.ownerId || this.isEmpty() || this.timer !== null || this.running) return;
    void this.drain();
  }

  /** Before sign-out (D8): try to send, then say how many still wait. */
  async prepareSignOut(): Promise<number> {
    await this.loading;
    await this.drain();
    return this.snapshotValue.items.length;
  }

  /**
   * Sends every waiting action in order. `quietFor`: the action the person is looking at in
   * the dialog; its refusal is returned to the dialog instead of becoming a notice.
   */
  async drain(quietFor?: string): Promise<Map<string, SendResult>> {
    while (this.running) await this.running;
    this.stopTimer();
    this.running = this.run(quietFor);
    try {
      return await this.running;
    } finally {
      this.running = null;
    }
  }

  private async run(quietFor?: string): Promise<Map<string, SendResult>> {
    const results = new Map<string, SendResult>();
    const ownerId = this.ownerId;
    for (const queued of [...this.snapshotValue.items]) {
      if (this.ownerId !== ownerId || !ownerId) break;
      const sentAt = new Date(this.deps.nowMs());
      const item = { ...queued, attempts: queued.attempts + 1, lastAttemptAt: sentAt.toISOString() };
      // "A send was tried" is stored before the request leaves, so Undo stays honest (D7).
      this.replace(queued, item);
      await this.persist();
      const error = await this.deps.send(item, sentAt).catch((): DbError => ({ kind: 'network' }));
      if (this.ownerId !== ownerId) break;
      const outcome = outcomeOf(error, item.action);
      results.set(item.requestId, { outcome, error });
      if (outcome === 'retry' || outcome === 'pause') {
        this.failures += 1;
        this.startTimer();
        break;
      }
      this.failures = 0;
      this.settle(item, outcome, error, item.requestId === quietFor);
      await this.persist();
      if (outcome === 'saved') this.deps.onSaved?.();
    }
    return results;
  }

  private settle(item: QueuedAction, outcome: SendOutcome, error: DbError | null, isQuiet: boolean): void {
    const items = this.snapshotValue.items.filter((i) => i.requestId !== item.requestId);
    // The dialog's own action is answered in the dialog; every other one becomes a notice.
    const isNotice = !isQuiet && (outcome === 'alreadyRecorded' || outcome === 'refused');
    if (!isNotice || error?.kind !== 'db') {
      this.update({ items });
      return;
    }
    const notice = noticeFor(item, outcome, error);
    this.update({ items, attention: [...this.snapshotValue.attention, notice] });
  }

  private replace(from: QueuedAction, to: QueuedAction): void {
    this.update({ items: this.snapshotValue.items.map((i) => (i === from ? to : i)) });
  }

  private persist(): Promise<void> {
    const { ownerId, items, attention } = this.snapshotValue;
    if (!ownerId) return this.writes;
    // Writes are chained so an older state never lands after a newer one. A failed write
    // keeps the action in memory; it is still sent (Risks).
    this.writes = this.writes
      .then(() => this.deps.store.saveQueue({ ownerId, items, attention }))
      .catch(() => undefined);
    return this.writes;
  }

  private update(change: Partial<Omit<QueueSnapshot, 'ownerId'>>): void {
    this.set({ ...this.snapshotValue, ...change });
  }

  private set(next: QueueSnapshot): void {
    this.snapshotValue = next;
    this.listeners.forEach((listener) => listener());
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      this.kick();
    }, backoffMs(this.failures));
  }

  /** Whether the item list changed (not just a send count): what Today needs to reload for. */
  itemsSignature(): string {
    const { items, attention } = this.snapshotValue;
    return `${items.map((i) => i.requestId).join(',')}|${attention.length}`;
  }

  private stopTimer(): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }
}
