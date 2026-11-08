import { startOfDay } from '@/domain/dose-rules';
import {
  newMedicine,
  planUpdate,
  startMedicine,
  stopMedicine,
  type IdFactory,
} from '@/domain/medicine-change';
import { validateMedicineInput } from '@/domain/medicine-validation';
import { nextDoseAt } from '@/domain/regimen';

import type { Clock, MedicineRepository } from '../repository';
import type {
  Medicine,
  MedicineErrorCode,
  MedicineInput,
  Result,
  SaveOutcome,
} from '../types';

import { buildDayViews } from './build-day';
import type { MockStore } from './mock-store';
import { ACCOUNT_ID } from './scenarios';

const NOT_FOUND_MESSAGE =
  'We could not find this medicine. It may have been removed. Go back to your list and try again.';

type MedicineResult<T> = Result<T, MedicineErrorCode>;

function fail<T>(code: MedicineErrorCode, message: string): MedicineResult<T> {
  return { ok: false, error: { code, message } };
}

function byName(a: Medicine, b: Medicine): number {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * In-memory stand-in for the medicines API (D6). Re-validates each write like a server would,
 * and shares its store with the dose repository, so Today updates at once.
 */
export class MockMedicineRepository implements MedicineRepository {
  private seq = 0;
  private readonly clock: Clock;
  private readonly store: MockStore;

  constructor(clock: Clock, store: MockStore) {
    this.clock = clock;
    this.store = store;
  }

  async list(): Promise<Medicine[]> {
    await Promise.resolve();
    const { medicines } = this.store.get();
    const active = medicines.filter((m) => m.stoppedAt === null).sort(byName);
    const stopped = medicines.filter((m) => m.stoppedAt !== null).sort(byName);
    return [...active, ...stopped];
  }

  async get(id: string): Promise<Medicine | null> {
    await Promise.resolve();
    return this.find(id) ?? null;
  }

  async create(input: MedicineInput): Promise<MedicineResult<SaveOutcome>> {
    await Promise.resolve();
    const now = this.clock.now();
    const invalid = validateMedicineInput(input, now);
    if (invalid) return fail('VALIDATION', invalid);
    const medicine = newMedicine(input, ACCOUNT_ID, now, this.newId);
    this.store.update((data) => ({ ...data, medicines: [...data.medicines, medicine] }));
    return this.saved(medicine.id, false, now);
  }

  async update(id: string, input: MedicineInput): Promise<MedicineResult<SaveOutcome>> {
    await Promise.resolve();
    const now = this.clock.now();
    const invalid = validateMedicineInput(input, now);
    if (invalid) return fail('VALIDATION', invalid);
    const current = this.find(id);
    if (!current) return fail('NOT_FOUND', NOT_FOUND_MESSAGE);
    const plan = planUpdate(current, input, now, this.todayViews(now), this.newId);
    this.replaceMedicine(plan.medicine);
    return this.saved(id, plan.changesStartTomorrow, now);
  }

  async previewUpdate(id: string, input: MedicineInput): Promise<{ changesStartTomorrow: boolean }> {
    await Promise.resolve();
    const now = this.clock.now();
    const current = this.find(id);
    if (!current) return { changesStartTomorrow: false };
    const plan = planUpdate(current, input, now, this.todayViews(now), this.newId);
    return { changesStartTomorrow: plan.changesStartTomorrow };
  }

  async stop(id: string): Promise<MedicineResult<Medicine>> {
    await Promise.resolve();
    const current = this.find(id);
    if (!current) return fail('NOT_FOUND', NOT_FOUND_MESSAGE);
    const result = stopMedicine(current, this.clock.now());
    if (result.ok) this.replaceMedicine(result.data);
    return result;
  }

  async start(id: string): Promise<MedicineResult<Medicine>> {
    await Promise.resolve();
    const current = this.find(id);
    if (!current) return fail('NOT_FOUND', NOT_FOUND_MESSAGE);
    const result = startMedicine(current, this.clock.now(), this.newId);
    if (result.ok) this.replaceMedicine(result.data);
    return result;
  }

  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }

  private readonly newId: IdFactory = (kind) => {
    this.seq += 1;
    return `${kind}-${this.seq}`;
  };

  private find(id: string): Medicine | undefined {
    return this.store.get().medicines.find((m) => m.id === id);
  }

  private todayViews(now: Date) {
    return buildDayViews(this.store.get(), startOfDay(now), now);
  }

  private replaceMedicine(medicine: Medicine): void {
    this.store.update((data) => ({
      ...data,
      medicines: data.medicines.map((m) => (m.id === medicine.id ? medicine : m)),
    }));
  }

  /** The outcome read back from the store after the write. */
  private saved(id: string, changesStartTomorrow: boolean, now: Date): MedicineResult<SaveOutcome> {
    const medicine = this.find(id);
    if (!medicine) return fail('NOT_FOUND', NOT_FOUND_MESSAGE);
    return { ok: true, data: { medicine, changesStartTomorrow, nextDoseAt: nextDoseAt(medicine, now) } };
  }
}
