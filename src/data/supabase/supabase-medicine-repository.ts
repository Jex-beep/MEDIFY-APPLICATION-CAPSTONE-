import { sortMedicines } from '@/domain/medicine-sort';
import { validateMedicineInput } from '@/domain/medicine-validation';

import type { Clock, MedicineRepository } from '../repository';
import type { Medicine, MedicineErrorCode, MedicineInput, Result, SaveOutcome } from '../types';

import { isGatewayError, isUuid, type MedicineGateway } from './gateway';
import { medicineFromEmbedded } from './medicine-row-mapper';
import { payloadFromInput } from './medicine-payload';
import type { Hub } from './realtime-hub';
import { medicineErrorFrom, readErrorMessage, RPC_MESSAGES } from './rpc-errors';
import { isRow, nullableDate, str } from './row-guards';
import { ReadError } from './read-error';

type MedicineResult<T> = Result<T, MedicineErrorCode>;

/**
 * Stand-in when a save succeeded but the medicine could not be read back. The form only needs
 * its id to close; the list replaces it with the stored medicine when it reloads.
 */
function provisionalMedicine(id: string, input: MedicineInput, now: Date): Medicine {
  const at = now.toISOString();
  return {
    id,
    accountId: '',
    name: input.name.trim(),
    dosage: input.dosage.trim(),
    form: input.form.trim(),
    mealRelation: input.mealRelation,
    createdAt: at,
    stoppedAt: null,
    versions: [{ id: `${id}-provisional`, effectiveFrom: at, priority: input.priority, regimen: input.regimen }],
  };
}

const notFound = <T>(): MedicineResult<T> => ({
  ok: false,
  error: { code: 'NOT_FOUND', message: RPC_MESSAGES.medicineNotFound },
});

/**
 * Medicines on Supabase (plan D10). Validates input with the same rules and messages as the
 * form, then lets save_medicine decide the rest (when an edit starts, D5).
 */
export class SupabaseMedicineRepository implements MedicineRepository {
  private readonly gateway: MedicineGateway;
  private readonly hub: Hub;
  private readonly clock: Clock;

  constructor(gateway: MedicineGateway, hub: Hub, clock: Clock) {
    this.gateway = gateway;
    this.hub = hub;
    this.clock = clock;
  }

  async list(): Promise<Medicine[]> {
    const result = await this.gateway.listMedicines();
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    if (!Array.isArray(result.data)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    const medicines = result.data.map(medicineFromEmbedded);
    if (medicines.some((m) => m === null)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    return sortMedicines(medicines as Medicine[]);
  }

  async get(id: string): Promise<Medicine | null> {
    if (!isUuid(id)) return null;
    const result = await this.gateway.getMedicine(id);
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    return result.data === null ? null : medicineFromEmbedded(result.data);
  }

  create(input: MedicineInput): Promise<MedicineResult<SaveOutcome>> {
    return this.save(input);
  }

  update(id: string, input: MedicineInput): Promise<MedicineResult<SaveOutcome>> {
    if (!isUuid(id)) return Promise.resolve(notFound());
    return this.save(input, id);
  }

  async previewUpdate(id: string, input: MedicineInput): Promise<{ changesStartTomorrow: boolean }> {
    if (!isUuid(id)) return { changesStartTomorrow: false };
    const result = await this.gateway.previewChange(id, payloadFromInput(input, id));
    if (isGatewayError(result)) {
      // Only a network failure falls back; the save itself still decides on the server.
      if (result.error.kind === 'network') return { changesStartTomorrow: false };
      throw new ReadError(result.error.kind, readErrorMessage(result.error));
    }
    return { changesStartTomorrow: isRow(result.data) && result.data.changes_start_tomorrow === true };
  }

  stop(id: string): Promise<MedicineResult<Medicine>> {
    return this.toggle(id, () => this.gateway.stop(id));
  }

  start(id: string): Promise<MedicineResult<Medicine>> {
    return this.toggle(id, () => this.gateway.start(id));
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  private async save(input: MedicineInput, id?: string): Promise<MedicineResult<SaveOutcome>> {
    const invalid = validateMedicineInput(input, this.clock.now());
    if (invalid) return { ok: false, error: { code: 'VALIDATION', message: invalid } };
    const result = await this.gateway.saveMedicine(payloadFromInput(input, id));
    if (isGatewayError(result)) return { ok: false, error: medicineErrorFrom(result.error, input.name) };
    // From here the medicine IS saved: never invite a resubmit (a second create would add a
    // duplicate medicine and duplicate doses). The list reloads through the hub.
    this.hub.emit();
    const data = isRow(result.data) ? result.data : null;
    const savedId = data ? str(data, 'medication_id') : undefined;
    if (!data || !savedId) {
      return {
        ok: false,
        error: { code: 'SAVED_NOT_REFRESHED', message: RPC_MESSAGES.savedNotRefreshed },
      };
    }
    const medicine =
      (await this.get(savedId).catch(() => null)) ??
      provisionalMedicine(savedId, input, this.clock.now());
    return {
      ok: true,
      data: {
        medicine,
        changesStartTomorrow: data.changes_start_tomorrow === true,
        nextDoseAt: nullableDate(data, 'next_dose_at') ?? null,
      },
    };
  }

  private async toggle(
    id: string,
    call: () => ReturnType<MedicineGateway['stop']>,
  ): Promise<MedicineResult<Medicine>> {
    if (!isUuid(id)) return notFound();
    const result = await call();
    if (isGatewayError(result)) {
      const name = await this.get(id).then((m) => m?.name).catch(() => undefined);
      return { ok: false, error: medicineErrorFrom(result.error, name) };
    }
    // The change IS saved; if it cannot be read back, say so instead of inviting a retry.
    this.hub.emit();
    const medicine = await this.get(id).catch(() => null);
    return medicine
      ? { ok: true, data: medicine }
      : { ok: false, error: { code: 'SAVED_NOT_REFRESHED', message: RPC_MESSAGES.changedNotRefreshed } };
  }
}
