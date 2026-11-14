import { isRecent } from '@/domain/as-needed';
import { AS_NEEDED_COPY, notAsNeededText, recentNotice } from '@/domain/as-needed-copy';
import { endOfDay, MAX_GUARD_MS, startOfDay } from '@/domain/dose-rules';

import type { AsNeededDay, AsNeededErrorCode, AsNeededIntake, AsNeededMedicine } from '../as-needed-types';
import type { AsNeededRepository, Clock } from '../repository';
import type { Hub } from '../supabase/realtime-hub';
import { RPC_MESSAGES } from '../supabase/rpc-errors';
import type { Medicine, RegimenVersion, Result } from '../types';

import type { DoseRecorded } from './mock-dose-repository';
import type { MockIntake, MockStore } from './mock-store';

/** system_timing.as_needed_recent_minutes on the server. */
const RECENT_MINUTES = 60;

type Failure = { ok: false; error: { code: AsNeededErrorCode; message: string } };
const fail = (code: AsNeededErrorCode, message: string): Failure => ({ ok: false, error: { code, message } });

const time = (iso: string) => new Date(iso).getTime();

/** The version in effect at `now`: a change that starts tomorrow does not count yet. */
function versionAt(medicine: Medicine, now: Date): RegimenVersion | undefined {
  return [...medicine.versions].reverse().find((v) => time(v.effectiveFrom) <= now.getTime());
}

const isAsNeededAt = (medicine: Medicine, now: Date) => versionAt(medicine, now)?.regimen.type === 'asNeeded';

function intakeView(intake: MockIntake): AsNeededIntake {
  const takenAt = new Date(intake.takenAt);
  return {
    id: intake.id,
    medicationId: intake.medicationId,
    takenAt,
    undoUntil: new Date(takenAt.getTime() + MAX_GUARD_MS),
  };
}

/**
 * The mock as-needed backend (it-9 D2-D4). Plays the server on the scenario clock: the same
 * order of checks as record_as_needed_dose, intakes kept when withdrawn, and the supply ledger
 * following each record and Undo through the same hook as scheduled doses.
 */
export class MockAsNeededRepository implements AsNeededRepository {
  private readonly clock: Clock;
  private readonly store: MockStore;
  private readonly hub: Hub;
  private readonly onRecorded: (event: DoseRecorded) => void;

  constructor(clock: Clock, store: MockStore, hub: Hub, onRecorded: (event: DoseRecorded) => void = () => {}) {
    this.clock = clock;
    this.store = store;
    this.hub = hub;
    this.onRecorded = onRecorded;
  }

  async getDay(date: Date): Promise<AsNeededDay> {
    await Promise.resolve();
    const now = this.clock.now();
    const from = startOfDay(date).getTime();
    const to = endOfDay(date).getTime();
    const medicines = this.store
      .get()
      .medicines.filter((m) => m.stoppedAt === null && isAsNeededAt(m, now))
      .map((m): AsNeededMedicine => {
        const standing = this.standing(m.id);
        return {
          medicationId: m.id,
          name: m.name,
          dosage: m.dosage,
          form: m.form,
          mealRelation: m.mealRelation,
          lastTakenAt: standing[0] ? new Date(standing[0].takenAt) : null,
          todayIntakes: standing.filter((i) => time(i.takenAt) >= from && time(i.takenAt) < to).map(intakeView),
        };
      })
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.medicationId.localeCompare(b.medicationId));
    return { medicines, recentMinutes: RECENT_MINUTES };
  }

  async record(
    medicationId: string,
    opts: { requestId: string; acknowledgeRecent: boolean },
  ): Promise<Result<AsNeededIntake, AsNeededErrorCode>> {
    await Promise.resolve();
    const now = this.clock.now();
    const medicine = this.store.get().medicines.find((m) => m.id === medicationId);
    if (!medicine || opts.requestId.length === 0) return fail('NOT_FOUND', AS_NEEDED_COPY.notFound);

    const replay = this.store.get().intakes.find((i) => i.id === opts.requestId);
    if (replay) {
      // A withdrawn intake's id is spent, and an id never moves to another medicine.
      const isSame = replay.medicationId === medicationId && replay.withdrawnAt === null;
      return isSame ? { ok: true, data: intakeView(replay) } : fail('NOT_FOUND', AS_NEEDED_COPY.notFound);
    }
    if (medicine.stoppedAt !== null) return fail('STOPPED', RPC_MESSAGES.stopped);
    if (!isAsNeededAt(medicine, now)) return fail('NOT_AS_NEEDED', notAsNeededText(medicine.name));

    const last = this.standing(medicationId)[0];
    const lastAt = last ? new Date(last.takenAt) : null;
    if (isRecent(lastAt, now, RECENT_MINUTES) && !opts.acknowledgeRecent) {
      return fail('RECENT_INTAKE', recentNotice(medicine.name, lastAt, now));
    }

    const intake: MockIntake = {
      id: opts.requestId,
      medicationId,
      takenAt: now.toISOString(),
      dosage: medicine.dosage,
      withdrawnAt: null,
    };
    this.store.update((data) => ({ ...data, intakes: [...data.intakes, intake] }));
    this.onRecorded({ medicationId, doseId: intake.id, status: 'confirmed' });
    this.hub.emit();
    return { ok: true, data: intakeView(intake) };
  }

  async withdraw(intakeId: string): Promise<Result<null, AsNeededErrorCode>> {
    await Promise.resolve();
    const now = this.clock.now();
    const intake = this.store.get().intakes.find((i) => i.id === intakeId);
    if (!intake) return fail('NOT_FOUND', AS_NEEDED_COPY.notFound);
    if (intake.withdrawnAt !== null) return fail('UNDO_EXPIRED', AS_NEEDED_COPY.undoUnavailable);
    if (now.getTime() >= time(intake.takenAt) + MAX_GUARD_MS) return fail('UNDO_EXPIRED', AS_NEEDED_COPY.undoExpired);
    // A stopped medicine does not block an Undo: correcting the record is always allowed.
    this.store.update((data) => ({
      ...data,
      intakes: data.intakes.map((i) => (i.id === intakeId ? { ...i, withdrawnAt: now.toISOString() } : i)),
    }));
    this.onRecorded({ medicationId: intake.medicationId, doseId: intake.id, status: 'withdrawn' });
    this.hub.emit();
    return { ok: true, data: null };
  }

  subscribe(listener: () => void): () => void {
    const offStore = this.store.subscribe(listener);
    const offHub = this.hub.listen(listener);
    return () => {
      offStore();
      offHub();
    };
  }

  /** A medicine's intakes that still stand, newest first. */
  private standing(medicationId: string): MockIntake[] {
    return this.store
      .get()
      .intakes.filter((i) => i.medicationId === medicationId && i.withdrawnAt === null)
      .sort((a, b) => time(b.takenAt) - time(a.takenAt));
  }
}
