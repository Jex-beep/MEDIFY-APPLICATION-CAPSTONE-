import { isValidCount, isValidThreshold, sortSupply } from '@/domain/supply';

import type { SupplyRepository } from '../repository';
import type { SupplyErrorCode, SupplyItem } from '../supply-types';
import type { Result } from '../types';

import { isGatewayError, isUuid, type GatewayResult } from './gateway';
import { ReadError } from './read-error';
import type { Hub } from './realtime-hub';
import { readErrorMessage, RPC_MESSAGES } from './rpc-errors';
import { SUPPLY_MESSAGES, supplyErrorFrom, type SupplyWrite } from './supply-errors';
import type { SupplyGateway } from './supply-gateway';
import { supplyItemFromRow } from './supply-row-mapper';

type SupplyResult = Result<SupplyItem, SupplyErrorCode>;

const fail = (code: SupplyErrorCode, message: string): SupplyResult => ({
  ok: false,
  error: { code, message },
});

/**
 * Supply on Supabase (it-5 D9). Ids and values are checked before any call; a write emits the
 * hub so every screen reloads at once; a write that succeeded but cannot be read back says so.
 */
export class SupabaseSupplyRepository implements SupplyRepository {
  private readonly gateway: SupplyGateway;
  private readonly hub: Hub;

  constructor(gateway: SupplyGateway, hub: Hub) {
    this.gateway = gateway;
    this.hub = hub;
  }

  async list(): Promise<SupplyItem[]> {
    const result = await this.gateway.list();
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    if (!Array.isArray(result.data)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    const items = result.data.map(supplyItemFromRow);
    // Never a partial list: one bad row fails the read.
    if (!items.every((i): i is SupplyItem => i !== null)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return sortSupply(items);
  }

  recordCount(medicationId: string, count: number): Promise<SupplyResult> {
    if (!isValidCount(count)) return Promise.resolve(fail('VALIDATION', SUPPLY_MESSAGES.invalidCount));
    return this.write(medicationId, 'count', () => this.gateway.refill(medicationId, count));
  }

  setThreshold(medicationId: string, days: number): Promise<SupplyResult> {
    if (!isValidThreshold(days)) {
      return Promise.resolve(fail('VALIDATION', SUPPLY_MESSAGES.invalidThreshold));
    }
    return this.write(medicationId, 'threshold', () => this.gateway.setThreshold(medicationId, days));
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  private async write(
    id: string,
    kind: SupplyWrite,
    call: () => Promise<GatewayResult>,
  ): Promise<SupplyResult> {
    if (!isUuid(id)) return fail('NOT_FOUND', SUPPLY_MESSAGES.notFound);
    const result = await call();
    if (isGatewayError(result)) return { ok: false, error: supplyErrorFrom(result.error, kind) };
    this.hub.emit();
    const read = await this.gateway.item(id);
    const item = isGatewayError(read) ? null : supplyItemFromRow(read.data);
    return item ? { ok: true, data: item } : fail('SAVED_NOT_REFRESHED', SUPPLY_MESSAGES.savedNotRefreshed);
  }
}
