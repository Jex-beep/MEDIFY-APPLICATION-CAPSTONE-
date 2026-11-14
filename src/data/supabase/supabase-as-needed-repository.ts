import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { endOfDay, startOfDay } from '@/domain/dose-rules';

import type { AsNeededDay, AsNeededErrorCode, AsNeededIntake } from '../as-needed-types';
import type { AsNeededRepository } from '../repository';
import type { Result } from '../types';

import { asNeededErrorFrom } from './as-needed-errors';
import type { AsNeededGateway } from './as-needed-gateway';
import { asNeededDayFromPayload, intakeFromResult, isWithdrawnIntake } from './as-needed-row-mapper';
import { isGatewayError, isUuid } from './gateway';
import { ReadError } from './read-error';
import type { Hub } from './realtime-hub';
import { readErrorMessage, RPC_MESSAGES } from './rpc-errors';

type Failure = { ok: false; error: { code: AsNeededErrorCode; message: string } };

const fail = (code: AsNeededErrorCode, message: string): Failure => ({ ok: false, error: { code, message } });

const UNNAMED = 'This medicine';

/**
 * As-needed doses on Supabase (it-9 D5). The server decides everything (the time, the
 * "recorded recently" question, the Undo window); this class checks ids before any call, maps
 * errors to plain language and emits the hub so every screen reloads at once.
 */
export class SupabaseAsNeededRepository implements AsNeededRepository {
  /** Names from the last read, for the error sentences that carry one. */
  private names: ReadonlyMap<string, string> = new Map();
  private readonly gateway: AsNeededGateway;
  private readonly hub: Hub;
  private readonly nowMs: () => number;

  constructor(gateway: AsNeededGateway, hub: Hub, nowMs: () => number = Date.now) {
    this.gateway = gateway;
    this.hub = hub;
    this.nowMs = nowMs;
  }

  async getDay(date: Date): Promise<AsNeededDay> {
    const day = startOfDay(date);
    const result = await this.gateway.fetchToday(day.toISOString(), endOfDay(day).toISOString());
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    const mapped = asNeededDayFromPayload(result.data);
    if (!mapped) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    this.names = new Map(mapped.medicines.map((m) => [m.medicationId, m.name]));
    return mapped;
  }

  async record(
    medicationId: string,
    opts: { requestId: string; acknowledgeRecent: boolean },
  ): Promise<Result<AsNeededIntake, AsNeededErrorCode>> {
    if (!isUuid(medicationId) || !isUuid(opts.requestId)) return fail('NOT_FOUND', AS_NEEDED_COPY.notFound);
    const result = await this.gateway.record({
      medicationId,
      requestId: opts.requestId,
      acknowledgeRecent: opts.acknowledgeRecent,
    });
    if (isGatewayError(result)) {
      // A refusal means this screen was out of date: reload it.
      if (result.error.kind === 'db') this.hub.emit();
      const name = this.names.get(medicationId) ?? UNNAMED;
      return { ok: false, error: asNeededErrorFrom(result.error, 'record', { name, now: new Date(this.nowMs()) }) };
    }
    this.hub.emit();
    const intake = intakeFromResult(result.data);
    // The write DID succeed. Say so (never "try again"); the hub signal reloads Today.
    return intake ? { ok: true, data: intake } : fail('RECORDED_NOT_REFRESHED', AS_NEEDED_COPY.recordedNotRefreshed);
  }

  async withdraw(intakeId: string): Promise<Result<null, AsNeededErrorCode>> {
    if (!isUuid(intakeId)) return fail('NOT_FOUND', AS_NEEDED_COPY.notFound);
    const result = await this.gateway.withdraw(intakeId);
    if (!isGatewayError(result)) {
      this.hub.emit();
      return { ok: true, data: null };
    }
    if (result.error.kind !== 'db') {
      return { ok: false, error: asNeededErrorFrom(result.error, 'withdraw', { name: UNNAMED, now: new Date(this.nowMs()) }) };
    }
    this.hub.emit();
    if (result.error.code === 'MDU01') return this.afterRefusedUndo(intakeId);
    return { ok: false, error: asNeededErrorFrom(result.error, 'withdraw', { name: UNNAMED, now: new Date(this.nowMs()) }) };
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  /**
   * The server refuses an Undo both when it is too late and when the intake is already
   * withdrawn (an earlier Undo whose answer was lost). Only say "it stays recorded" when the
   * row shows that it does.
   */
  private async afterRefusedUndo(intakeId: string): Promise<Result<null, AsNeededErrorCode>> {
    const read = await this.gateway.fetchIntake(intakeId);
    if (isGatewayError(read) || read.data === null || read.data === undefined) {
      return fail('UNDO_EXPIRED', AS_NEEDED_COPY.undoUnavailable);
    }
    if (isWithdrawnIntake(read.data)) return { ok: true, data: null };
    return fail('UNDO_EXPIRED', AS_NEEDED_COPY.undoExpired);
  }
}
