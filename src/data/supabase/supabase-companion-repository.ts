import { endOfDay, startOfDay } from '@/domain/dose-rules';
import { validateInvitePhone } from '@/domain/companion-validation';

import type { CompanionErrorCode, CompanionOverview, Pairing, PersonView } from '../companion-types';
import type { CompanionRepository } from '../repository';
import type { Result } from '../types';

import { COMPANION_MESSAGES, companionErrorFrom } from './companion-errors';
import type { CompanionGateway } from './companion-gateway';
import { companionDoseFromRow, companionMedicineFromRow } from './companion-row-mapper';
import { isGatewayError, isUuid, type DbError, type GatewayResult } from './gateway';
import { overviewFrom, pairingFromRow } from './pairing-row-mapper';
import { ReadError } from './read-error';
import type { Hub } from './realtime-hub';
import { readErrorMessage, RPC_MESSAGES } from './rpc-errors';

type CompanionResult<T> = Result<T, CompanionErrorCode>;

const NOT_FOUND: CompanionResult<never> = {
  ok: false,
  error: { code: 'NOT_FOUND', message: COMPANION_MESSAGES.notFound },
};

/** Every row mapped, or null when any one fails: never a partial list. */
function mapAll<T>(data: unknown, map: (row: unknown) => T | null): T[] | null {
  if (!Array.isArray(data)) return null;
  const mapped = data.map(map);
  return mapped.every((m): m is T => m !== null) ? mapped : null;
}

/**
 * Companions on Supabase (it-4 D13). Ids are checked before any call, the phone number is
 * validated before the request, and every error becomes plain language.
 */
export class SupabaseCompanionRepository implements CompanionRepository {
  private readonly gateway: CompanionGateway;
  private readonly hub: Hub;
  /** For "{name} is already your companion." */
  private companionName: string | null = null;

  constructor(gateway: CompanionGateway, hub: Hub) {
    this.gateway = gateway;
    this.hub = hub;
  }

  async overview(): Promise<CompanionOverview> {
    const overview = overviewFrom(await this.pairings());
    this.companionName = overview.myCompanion?.counterpartName ?? null;
    return overview;
  }

  async invite(phone: string): Promise<CompanionResult<{ invitedPhone: string }>> {
    const checked = validateInvitePhone(phone);
    if ('error' in checked) return { ok: false, error: { code: 'INVALID_PHONE', message: checked.error } };
    const result = await this.gateway.invite(checked.phone);
    if (isGatewayError(result)) {
      return { ok: false, error: companionErrorFrom(result.error, 'write', this.companionName) };
    }
    this.hub.emit();
    return { ok: true, data: { invitedPhone: checked.phone } };
  }

  respond(pairingId: string, accept: boolean): Promise<CompanionResult<null>> {
    return this.write(pairingId, () =>
      accept ? this.gateway.accept(pairingId) : this.gateway.decline(pairingId),
    );
  }

  pause(id: string): Promise<CompanionResult<null>> {
    return this.write(id, () => this.gateway.setStatus(id, 'paused'));
  }

  resume(id: string): Promise<CompanionResult<null>> {
    return this.write(id, () => this.gateway.setStatus(id, 'active'));
  }

  end(pairing: Pairing): Promise<CompanionResult<null>> {
    if (pairing.role === 'invitee') return Promise.resolve(NOT_FOUND);
    return this.write(pairing.id, () =>
      pairing.role === 'companion'
        ? this.gateway.leave(pairing.id)
        : this.gateway.setStatus(pairing.id, 'revoked'),
    );
  }

  async viewPerson(pairingId: string, day: Date): Promise<CompanionResult<PersonView>> {
    if (!isUuid(pairingId)) return NOT_FOUND;
    const from = startOfDay(day).toISOString();
    const to = endOfDay(day).toISOString();
    const [pairings, medicines, doses] = await Promise.all([
      this.gateway.myPairings(),
      this.gateway.medicines(pairingId),
      this.gateway.day(pairingId, from, to),
    ]);
    const failed = [medicines, doses, pairings].find(isGatewayError);
    if (failed) return { ok: false, error: this.readError(failed.error) };
    const rows = mapAll((pairings as { data: unknown }).data, pairingFromRow);
    const person = rows?.find((p) => p.id === pairingId && p.role === 'companion');
    const mappedMeds = mapAll((medicines as { data: unknown }).data, companionMedicineFromRow);
    const mappedDoses = mapAll((doses as { data: unknown }).data, companionDoseFromRow);
    if (!rows || !mappedMeds || !mappedDoses) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    if (!person?.counterpartName) return NOT_FOUND;
    return {
      ok: true,
      data: { pairingId, name: person.counterpartName, medicines: mappedMeds, doses: mappedDoses },
    };
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  private async pairings(): Promise<Pairing[]> {
    const result = await this.gateway.myPairings();
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    const rows = mapAll(result.data, pairingFromRow);
    if (!rows) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return rows;
  }

  private readError(error: DbError) {
    return companionErrorFrom(error, 'read');
  }

  private async write(id: string, call: () => Promise<GatewayResult>): Promise<CompanionResult<null>> {
    if (!isUuid(id)) return NOT_FOUND;
    const result = await call();
    if (isGatewayError(result)) return { ok: false, error: companionErrorFrom(result.error, 'write') };
    this.hub.emit();
    return { ok: true, data: null };
  }
}
