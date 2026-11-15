import { startOfDay } from '@/domain/dose-rules';
import { OFFLINE_COPY, queueLabel } from '@/domain/offline-copy';
import { toDayKey } from '@/lib/dates';

import type { DoseRepository } from '../repository';
import { isUuid } from '../supabase/gateway';
import { ReadError } from '../supabase/read-error';
import { RPC_MESSAGES } from '../supabase/rpc-errors';
import type { Hub } from '../supabase/realtime-hub';
import { isRow } from '../supabase/row-guards';
import { mapDay, mapRows, type RawDay, type SupabaseDoseRepository } from '../supabase/supabase-dose-repository';
import type { DayDoses, DoseView, Result } from '../types';

import { localRefusal } from './local-checks';
import { applyQueue, type RawRow } from './offline-rows';
import type { OfflineQueue } from './offline-queue';
import type { OfflineStore } from './offline-store';
import type { OfflineSync } from './offline-sync';
import type { QueuedActionKind } from './offline-types';

export interface OfflineDoseDeps {
  inner: SupabaseDoseRepository;
  queue: OfflineQueue;
  store: OfflineStore;
  sync: OfflineSync;
  hub: Hub;
  nowMs?: () => number;
}

const fail = (code: 'ALREADY_RECORDED' | 'NETWORK' | 'SAVED_ON_PHONE' | 'SYNC_PENDING', message: string) =>
  ({ ok: false, error: { code, message } }) as const;

/**
 * Today on the phone with offline mode (it-11). Wraps the Supabase repository:
 *  - reads save the day's raw rows for the bound account; a read that cannot reach Medify
 *    shows that account's saved rows for the same day, with states worked out at the phone
 *    clock (D9); any other failure is never hidden;
 *  - every read lays this account's queued actions over the rows (also for reminders, FR-29);
 *  - confirm and skip are queued first, then sent at once (D1); Undo of a waiting confirmation
 *    takes it off the queue only while it was never sent (D7).
 */
export class OfflineDoseRepository implements DoseRepository {
  private readonly deps: Required<OfflineDoseDeps>;

  constructor(deps: OfflineDoseDeps) {
    this.deps = { nowMs: Date.now, ...deps };
  }

  async getDay(date: Date): Promise<DayDoses> {
    const { inner, queue, store, sync } = this.deps;
    const ownerId = queue.ownerId;
    if (!ownerId) return inner.getDay(date);
    const dayKey = toDayKey(startOfDay(date));
    let raw: RawDay;
    try {
      raw = await inner.readDayRaw(date);
    } catch (error) {
      if (!(error instanceof ReadError) || error.kind !== 'network') throw error;
      const saved = await store.loadDay(ownerId, dayKey);
      sync.setReadState(true, saved ? new Date(saved.savedAt) : null);
      if (!saved || queue.ownerId !== ownerId) throw error;
      return { ...this.build(date, saved, true), savedAt: new Date(saved.savedAt) };
    }
    // Saved only when the rows are this account's (never another account's under its name).
    if (isRow(raw.profile) && raw.profile.id === ownerId && queue.ownerId === ownerId) {
      const savedAt = new Date(this.deps.nowMs()).toISOString();
      await store.saveDay({ ownerId, dayKey, savedAt, profile: raw.profile, rows: raw.rows }).catch(() => undefined);
    }
    sync.setReadState(false, null);
    queue.kick();
    const day = this.build(date, raw, false);
    await inner.vouchForSync();
    return day;
  }

  async listBetween(from: Date, to: Date): Promise<DoseView[]> {
    return this.views(await this.deps.inner.readBetweenRaw(from, to), false);
  }

  confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>> {
    return this.act(doseId, 'confirm', opts.late);
  }

  skip(doseId: string): Promise<Result<DoseView>> {
    return this.act(doseId, 'skip', false);
  }

  async withdraw(doseId: string): Promise<Result<DoseView>> {
    const { queue, inner, hub } = this.deps;
    const item = queue.itemFor(doseId);
    if (!item || item.action !== 'confirm') return inner.withdraw(doseId);
    const answer = await queue.cancel(doseId);
    if (answer === 'sent') return fail('SYNC_PENDING', OFFLINE_COPY.syncPending);
    hub.emit();
    const view = await this.savedView(doseId);
    return view ? { ok: true, data: view } : inner.withdraw(doseId);
  }

  subscribe(listener: () => void): () => void {
    const { inner, queue } = this.deps;
    let signature = queue.itemsSignature();
    const offHub = inner.subscribe(listener);
    // Reload when an action is added or leaves the queue, not on every send attempt.
    const offQueue = queue.subscribe(() => {
      const next = queue.itemsSignature();
      if (next === signature) return;
      signature = next;
      listener();
    });
    return () => {
      offHub();
      offQueue();
    };
  }

  private async act(doseId: string, action: QueuedActionKind, isLate: boolean): Promise<Result<DoseView>> {
    const { queue, inner, hub } = this.deps;
    if (!queue.ownerId) return action === 'confirm' ? inner.confirm(doseId, { late: isLate }) : inner.skip(doseId);
    if (!isUuid(doseId)) return { ok: false, error: { code: 'NOT_FOUND', message: RPC_MESSAGES.doseNotFound } };
    if (queue.itemFor(doseId)) return fail('ALREADY_RECORDED', OFFLINE_COPY.alreadyQueued);
    const now = this.deps.nowMs();
    const local = await this.savedView(doseId);
    const refusal = local ? localRefusal(local, action, isLate, now) : null;
    if (refusal) return { ok: false, error: refusal };
    const added = await queue.enqueue({
      doseId,
      action,
      actedAt: new Date(now),
      label: local ? queueLabel(local) : 'A dose',
    });
    if (!added.ok) {
      if (added.error === 'DUPLICATE') return fail('ALREADY_RECORDED', OFFLINE_COPY.alreadyQueued);
      return fail('NETWORK', OFFLINE_COPY.queueFull);
    }
    // Known to be offline: keep it unsent (Undo stays possible); the next good read sends it.
    const isOffline = this.deps.sync.snapshot().isOffline;
    const result = isOffline ? undefined : (await queue.drain(added.item.requestId)).get(added.item.requestId);
    if (result?.outcome === 'saved') return inner.readBack(doseId, action);
    if ((result?.outcome === 'refused' || result?.outcome === 'alreadyRecorded') && result.error) {
      hub.emit(); // A refusal means this screen was out of date.
      return { ok: false, error: await inner.errorFor(result.error, action, doseId) };
    }
    // Waiting to sync: show it as the phone sees it now.
    const view = await this.savedView(doseId);
    return view?.pendingSync ? { ok: true, data: view } : fail('SAVED_ON_PHONE', OFFLINE_COPY.savedOnPhone);
  }

  /** The dose from this account's saved list for its day, with the queue laid over it. */
  private async savedView(doseId: string): Promise<DoseView | null> {
    const { queue, store } = this.deps;
    const ownerId = queue.ownerId;
    if (!ownerId) return null;
    const today = new Date(this.deps.nowMs());
    for (const day of [today, new Date(startOfDay(today).getTime() - 1)]) {
      const saved = await store.loadDay(ownerId, toDayKey(startOfDay(day)));
      if (!saved || !saved.rows.some((r) => isRow(r) && r.id === doseId)) continue;
      try {
        return this.views(saved.rows, true).find((d) => d.id === doseId) ?? null;
      } catch {
        return null;
      }
    }
    return null;
  }

  private build(date: Date, raw: RawDay, isOffline: boolean): DayDoses {
    const server = this.rowsOf(raw.rows);
    const rows = applyQueue(server, this.items(), this.deps.nowMs(), { deriveAll: isOffline });
    const day = mapDay(date, { profile: raw.profile, rows });
    return { ...day, doses: this.attachPending(day.doses, server) };
  }

  private views(rawRows: readonly unknown[], deriveAll: boolean): DoseView[] {
    const server = this.rowsOf(rawRows);
    const rows = applyQueue(server, this.items(), this.deps.nowMs(), { deriveAll });
    return this.attachPending(mapRows(rows), server);
  }

  /** pendingSync only where the queue was laid over (the server had not resolved the dose). */
  private attachPending(doses: DoseView[], serverRows: readonly RawRow[]): DoseView[] {
    const open = new Set(serverRows.filter((r) => r.status === 'pending' || r.status === 'missed').map((r) => r.id));
    return doses.map((dose) => {
      const item = this.deps.queue.itemFor(dose.id);
      if (!item || !open.has(dose.id)) return dose;
      return { ...dose, pendingSync: { action: item.action, at: new Date(item.actedAt), canUndo: item.attempts === 0 } };
    });
  }

  /** One malformed row fails the whole list, as online: never a partial list. */
  private rowsOf(rows: readonly unknown[]): RawRow[] {
    if (!rows.every(isRow)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return rows as RawRow[];
  }

  private items() {
    return this.deps.queue.snapshot().items;
  }
}
