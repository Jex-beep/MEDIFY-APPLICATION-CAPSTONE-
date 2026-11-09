import type {
  DoseView,
  Medicine,
  MedicineErrorCode,
  MedicineInput,
  Regimen,
  RegimenVersion,
  Result,
} from '@/data/types';

import { endOfDay } from './dose-rules';

/** Makes a new id for a medicine, a regimen version, or a slot / taper step. */
export type IdFactory = (kind: 'med' | 'ver' | 'slot') => string;

/** A copy of the regimen with new slot and step ids (an edit creates a new version). */
export function withFreshIds(regimen: Regimen, newId: IdFactory): Regimen {
  switch (regimen.type) {
    case 'daily':
    case 'alternateDay':
      return { ...regimen, slots: regimen.slots.map((s) => ({ ...s, id: newId('slot') })) };
    case 'tapering':
      return {
        ...regimen,
        steps: regimen.steps.map((s) => ({ ...s, id: newId('slot') })),
        slots: regimen.slots.map((s) => ({ ...s, id: newId('slot') })),
      };
    case 'interval':
    case 'asNeeded':
      return regimen;
  }
}

/**
 * The regimen without ids and per-time meal overrides, for comparison. The form cannot set
 * per-time meal overrides (deferred), so they do not count as a change.
 */
function comparable(regimen: Regimen): unknown {
  switch (regimen.type) {
    case 'daily':
    case 'alternateDay':
    case 'tapering': {
      const slots = regimen.slots.map((s) => s.timing);
      if (regimen.type === 'daily') return { type: regimen.type, slots };
      if (regimen.type === 'alternateDay') {
        return { type: regimen.type, startDate: regimen.startDate, slots };
      }
      const steps = regimen.steps.map(({ dosage, startDate, endDate }) => ({
        dosage,
        startDate,
        endDate,
      }));
      return { type: regimen.type, steps, slots };
    }
    case 'interval':
    case 'asNeeded':
      return regimen;
  }
}

/** True when the schedule itself differs (ids and per-time meal overrides are ignored). */
export function isRegimenChanged(a: Regimen, b: Regimen): boolean {
  return JSON.stringify(comparable(a)) !== JSON.stringify(comparable(b));
}

function plainFields(input: MedicineInput) {
  return {
    name: input.name.trim(),
    dosage: input.dosage.trim(),
    form: input.form.trim(),
    mealRelation: input.mealRelation,
  };
}

export function newMedicine(
  input: MedicineInput,
  accountId: string,
  now: Date,
  newId: IdFactory,
): Medicine {
  const nowIso = now.toISOString();
  return {
    id: newId('med'),
    accountId,
    ...plainFields(input),
    createdAt: nowIso,
    stoppedAt: null,
    versions: [
      {
        id: newId('ver'),
        effectiveFrom: nowIso,
        priority: input.priority,
        regimen: withFreshIds(input.regimen, newId),
      },
    ],
  };
}

export interface PlannedUpdate {
  medicine: Medicine;
  changesStartTomorrow: boolean;
}

/** True when any of today's doses of this medicine has opened or has an event (D4). */
export function hasTodayStarted(medicineId: string, todayViews: readonly DoseView[], now: Date) {
  return todayViews.some(
    (v) =>
      v.medication.id === medicineId &&
      (v.opensAt.getTime() <= now.getTime() || v.state !== 'notYetOpen'),
  );
}

/**
 * Applies an edit (D4). Plain fields apply at once. A regimen or priority change creates a
 * new version: from now if today's doses have not begun, otherwise from tomorrow, so an edit
 * never creates a second dose on the same day. A pending version is replaced, not stacked.
 */
export function planUpdate(
  medicine: Medicine,
  input: MedicineInput,
  now: Date,
  todayViews: readonly DoseView[],
  newId: IdFactory,
): PlannedUpdate {
  const latest = medicine.versions[medicine.versions.length - 1];
  const updated = { ...medicine, ...plainFields(input) };
  const isScheduleChanged =
    isRegimenChanged(latest.regimen, input.regimen) || latest.priority !== input.priority;
  if (!isScheduleChanged) return { medicine: updated, changesStartTomorrow: false };

  const isStarted = hasTodayStarted(medicine.id, todayViews, now);
  const effectiveFrom = isStarted ? endOfDay(now) : now;
  const kept = medicine.versions.filter((v) => new Date(v.effectiveFrom).getTime() <= now.getTime());
  const version: RegimenVersion = {
    id: newId('ver'),
    effectiveFrom: effectiveFrom.toISOString(),
    priority: input.priority,
    regimen: withFreshIds(input.regimen, newId),
  };
  return {
    medicine: { ...updated, versions: [...kept, version] },
    changesStartTomorrow: isStarted,
  };
}

export function stopMedicine(
  medicine: Medicine,
  now: Date,
): Result<Medicine, MedicineErrorCode> {
  if (medicine.stoppedAt !== null) {
    return {
      ok: false,
      error: { code: 'ALREADY_STOPPED', message: `${medicine.name} is already stopped.` },
    };
  }
  return { ok: true, data: { ...medicine, stoppedAt: now.toISOString() } };
}

/**
 * Start again (D5): clears the stop and adds a copy of the version in effect now, from now,
 * with a new version id but the same slot ids, so doses recorded earlier still match.
 * A pending version (an edit that starts tomorrow) stays after it, unchanged.
 */
export function startMedicine(
  medicine: Medicine,
  now: Date,
  newId: IdFactory,
): Result<Medicine, MedicineErrorCode> {
  if (medicine.stoppedAt === null) {
    return {
      ok: false,
      error: { code: 'NOT_STOPPED', message: `${medicine.name} is already on your schedule.` },
    };
  }
  const isStarted = (v: RegimenVersion) => new Date(v.effectiveFrom).getTime() <= now.getTime();
  const kept = medicine.versions.filter(isStarted);
  const pending = medicine.versions.filter((v) => !isStarted(v));
  const current = kept[kept.length - 1] ?? medicine.versions[0];
  const copy: RegimenVersion = {
    ...current,
    id: newId('ver'),
    effectiveFrom: now.toISOString(),
    resumedAfterStopAt: medicine.stoppedAt,
  };
  return {
    ok: true,
    data: { ...medicine, stoppedAt: null, versions: [...kept, copy, ...pending] },
  };
}
