import { dosesPerDay, isValidCount, isValidThreshold, sortSupply, supplyStatus, toSupplyState } from '@/domain/supply';
import { versionForDay } from '@/domain/regimen';

import type { Clock, SupplyRepository } from '../repository';
import { SUPPLY_MESSAGES } from '../supabase/supply-errors';
import type { Hub } from '../supabase/realtime-hub';
import type { SupplyErrorCode, SupplyItem } from '../supply-types';
import type { Medicine, Result } from '../types';

import type { DoseRecorded } from './mock-dose-repository';
import type { MockStore } from './mock-store';
import type { MockSupplyStore } from './mock-supply-store';

type SupplyResult = Result<SupplyItem, SupplyErrorCode>;

const fail = (code: SupplyErrorCode, message: string): SupplyResult => ({
  ok: false,
  error: { code, message },
});

/** Confirmed (on time or late) takes one; an Undo gives back what that dose took (it-5 D2). */
export function followDoses(supply: MockSupplyStore): (event: DoseRecorded) => void {
  return ({ medicationId, doseId, status }) => {
    if (status === 'confirmed' || status === 'confirmedLate') supply.consume(medicationId, doseId);
    else if (status === 'withdrawn') supply.restore(medicationId, doseId);
  };
}

/**
 * The mock Supply (it-5 D9). Plays the server: items are built from the shared medicines
 * (active only) with the same domain rules as the database, and the ledger follows doses
 * through the dose repository's callback, so confirm / Undo parity matches D2.
 */
export class MockSupplyRepository implements SupplyRepository {
  private readonly supply: MockSupplyStore;
  private readonly store: MockStore;
  private readonly hub: Hub;
  private readonly clock: Clock;

  constructor(supply: MockSupplyStore, store: MockStore, hub: Hub, clock: Clock) {
    this.supply = supply;
    this.store = store;
    this.hub = hub;
    this.clock = clock;
  }

  async list(): Promise<SupplyItem[]> {
    await Promise.resolve();
    return sortSupply(this.active().map((med) => this.itemFor(med)));
  }

  async recordCount(medicationId: string, count: number): Promise<SupplyResult> {
    await Promise.resolve();
    if (!isValidCount(count)) return fail('VALIDATION', SUPPLY_MESSAGES.invalidCount);
    const med = this.find(medicationId);
    if (!med) return fail('NOT_FOUND', SUPPLY_MESSAGES.notFound);
    this.supply.recount(medicationId, count, this.clock.now());
    this.hub.emit();
    return { ok: true, data: this.itemFor(med) };
  }

  async setThreshold(medicationId: string, days: number): Promise<SupplyResult> {
    await Promise.resolve();
    if (!isValidThreshold(days)) return fail('VALIDATION', SUPPLY_MESSAGES.invalidThreshold);
    const med = this.find(medicationId);
    if (!med) return fail('NOT_FOUND', SUPPLY_MESSAGES.notFound);
    this.supply.setThreshold(medicationId, days);
    this.hub.emit();
    return { ok: true, data: this.itemFor(med) };
  }

  subscribe(listener: () => void): () => void {
    const offSupply = this.supply.subscribe(listener);
    const offStore = this.store.subscribe(listener);
    const offHub = this.hub.listen(listener);
    return () => {
      offSupply();
      offStore();
      offHub();
    };
  }

  private active(): Medicine[] {
    return this.store.get().medicines.filter((m) => m.stoppedAt === null);
  }

  private find(id: string): Medicine | undefined {
    return this.active().find((m) => m.id === id);
  }

  private itemFor(med: Medicine): SupplyItem {
    const version = versionForDay(med, this.clock.now()) ?? med.versions[med.versions.length - 1];
    const perDay = dosesPerDay(version.regimen);
    const isAsNeeded = version.regimen.type === 'asNeeded';
    const ledger = this.supply.ledger(med.id);
    const thresholdDays = this.supply.threshold(med.id);
    const status = supplyStatus(perDay, ledger.remaining, thresholdDays, ledger.tracked);
    return {
      medicationId: med.id,
      name: med.name,
      dosage: med.dosage,
      form: med.form,
      isAsNeeded,
      remaining: ledger.tracked ? ledger.remaining : null,
      thresholdDays,
      dosesPerDay: perDay,
      daysLeft: ledger.tracked ? status.daysRemaining : null,
      state: toSupplyState({ isTracked: ledger.tracked, isOut: status.isOut, isAsNeeded, isLow: status.isLow }),
      lastCountedAt: this.supply.countedAt(med.id),
    };
  }
}
