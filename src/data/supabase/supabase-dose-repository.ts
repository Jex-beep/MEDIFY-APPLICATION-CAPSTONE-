import { endOfDay, startOfDay } from '@/domain/dose-rules';
import { toDayKey } from '@/lib/dates';

import type { DoseRepository } from '../repository';
import type { DayDoses, DoseErrorCode, DoseView, Profile, Result } from '../types';

import { doseViewFromRow } from './dose-row-mapper';
import { isGatewayError, isUuid, type DbError, type DoseGateway, type GatewayResult } from './gateway';
import { ReadError } from './read-error';
import type { Hub } from './realtime-hub';
import { doseErrorFrom, readErrorMessage, RPC_MESSAGES, type DoseOperation } from './rpc-errors';
import { isRow, str } from './row-guards';

function unwrap(result: GatewayResult): unknown {
  if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
  return result.data;
}

function profileFrom(value: unknown): Profile {
  const id = isRow(value) ? str(value, 'id') : undefined;
  const displayName = isRow(value) ? str(value, 'display_name') : undefined;
  if (!id || !displayName) throw new ReadError('invalid', RPC_MESSAGES.unknown);
  return { id, displayName };
}

/** The sync heartbeat is sent at most this often (it-4 D9). */
export const SYNC_INTERVAL_MS = 60_000;

/** A day's raw rows and profile row, before mapping (it-11: the phone saves these). */
export interface RawDay {
  profile: unknown;
  rows: unknown[];
}

export interface DoseRepositoryOptions {
  /**
   * Whether this account's confirmations on this phone are all on the server (it-11 D6).
   * While false the sync heartbeat is never sent, so an alert says "could not be verified".
   */
  canVouchForSync?: () => boolean;
}

/** Rows as DoseViews. One bad row fails the whole list: never a partial list. */
export function mapRows(rows: unknown): DoseView[] {
  if (!Array.isArray(rows)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
  const doses = rows.map(doseViewFromRow);
  if (doses.some((d) => d === null)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
  return doses as DoseView[];
}

export function mapDay(date: Date, raw: RawDay): DayDoses {
  return { date: startOfDay(date), profile: profileFrom(raw.profile), doses: mapRows(raw.rows) };
}

/**
 * Today on Supabase (plan D10). The server decides every card state (v_day_doses.card_state);
 * this class only reads, writes through the dose RPCs, and maps errors to plain language.
 */
export class SupabaseDoseRepository implements DoseRepository {
  private toppedUpDay: string | null = null;
  private lastSyncAt: number | null = null;
  private readonly gateway: DoseGateway;
  private readonly hub: Hub;
  private readonly nowMs: () => number;
  private readonly canVouchForSync: () => boolean;

  constructor(gateway: DoseGateway, hub: Hub, nowMs: () => number = Date.now, options: DoseRepositoryOptions = {}) {
    this.gateway = gateway;
    this.hub = hub;
    this.nowMs = nowMs;
    this.canVouchForSync = options.canVouchForSync ?? (() => true);
  }

  /** Forget per-session state (sign-out). */
  resetSession(): void {
    this.toppedUpDay = null;
    this.lastSyncAt = null;
  }

  async getDay(date: Date): Promise<DayDoses> {
    const day = mapDay(date, await this.readDayRaw(date));
    await this.vouchForSync();
    return day;
  }

  /** The day's profile and rows, unmapped. Throws ReadError (kind 'network' when offline). */
  async readDayRaw(date: Date): Promise<RawDay> {
    const day = startOfDay(date);
    await this.topUpOnce(toDayKey(day));
    const [profileResult, rowsResult] = await Promise.all([
      this.gateway.fetchProfile(),
      this.gateway.fetchDay(day.toISOString(), endOfDay(day).toISOString()),
    ]);
    const profile = unwrap(profileResult);
    const rows = unwrap(rowsResult);
    if (!Array.isArray(rows)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return { profile, rows };
  }

  /**
   * Reminders (it-10 D1): the same rows as Today, for any period. Tops up first, so the next
   * two days exist; sends no sync heartbeat (only a Today read vouches for that).
   */
  async listBetween(from: Date, to: Date): Promise<DoseView[]> {
    return mapRows(await this.readBetweenRaw(from, to));
  }

  async readBetweenRaw(from: Date, to: Date): Promise<unknown[]> {
    await this.topUpOnce(toDayKey(startOfDay(new Date(this.nowMs()))));
    const rows = unwrap(await this.gateway.fetchDay(from.toISOString(), to.toISOString()));
    if (!Array.isArray(rows)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return rows;
  }

  confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>> {
    return this.write(doseId, 'confirm', () => this.gateway.confirm(doseId, opts.late));
  }

  skip(doseId: string): Promise<Result<DoseView>> {
    return this.write(doseId, 'skip', () => this.gateway.skip(doseId));
  }

  withdraw(doseId: string): Promise<Result<DoseView>> {
    return this.write(doseId, 'withdraw', () => this.gateway.withdraw(doseId));
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  /** Once per local day per session; a failure is ignored and retried on the next load. */
  private async topUpOnce(dayKey: string): Promise<void> {
    if (this.toppedUpDay === dayKey) return;
    const result = await this.gateway.topUp();
    if (!isGatewayError(result)) this.toppedUpDay = dayKey;
  }

  /**
   * A successful read with nothing waiting on this phone means the server may treat this
   * account's confirmations as current (C18, it-11 D6). Failures are ignored.
   */
  async vouchForSync(): Promise<void> {
    if (!this.canVouchForSync()) return;
    const now = this.nowMs();
    if (this.lastSyncAt !== null && now - this.lastSyncAt < SYNC_INTERVAL_MS) return;
    this.lastSyncAt = now;
    try {
      await this.gateway.recordSync();
    } catch {
      // Best effort only.
    }
  }

  private async write(
    doseId: string,
    operation: DoseOperation,
    call: () => Promise<GatewayResult>,
  ): Promise<Result<DoseView>> {
    if (!isUuid(doseId)) return { ok: false, error: { code: 'NOT_FOUND', message: RPC_MESSAGES.doseNotFound } };
    const result = await call();
    if (isGatewayError(result)) return { ok: false, error: await this.errorFor(result.error, operation, doseId) };
    this.hub.emit();
    return this.readBack(doseId, operation);
  }

  /** The dose after a successful write, or RECORDED_NOT_REFRESHED (never "try again"). */
  async readBack(doseId: string, operation: DoseOperation): Promise<Result<DoseView>> {
    const fresh = await this.gateway.fetchDose(doseId);
    const view = isGatewayError(fresh) ? null : doseViewFromRow(fresh.data);
    if (!view) {
      // The write DID succeed. Say so (never "try again"); the hub signal reloads Today.
      return {
        ok: false,
        error: {
          code: 'RECORDED_NOT_REFRESHED',
          message: RPC_MESSAGES.recordedNotRefreshed[operation],
        },
      };
    }
    return { ok: true, data: view };
  }

  /** The plain-language error for a dose write; the guard message names the medicine. */
  async errorFor(error: DbError, operation: DoseOperation, doseId: string): Promise<{ code: DoseErrorCode; message: string }> {
    const name = error.kind === 'db' && error.code === 'MDG01' ? await this.nameOf(doseId) : undefined;
    return doseErrorFrom(error, operation, name);
  }

  private async nameOf(doseId: string): Promise<string | undefined> {
    const fresh = await this.gateway.fetchDose(doseId);
    return isGatewayError(fresh) ? undefined : doseViewFromRow(fresh.data)?.medication.name;
  }
}
