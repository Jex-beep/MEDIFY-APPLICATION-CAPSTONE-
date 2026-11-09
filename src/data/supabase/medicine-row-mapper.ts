import type { Medicine, Regimen, RegimenVersion, TaperStep, TimingSlot } from '../types';

import { parseRegimen } from './parse-regimen';
import {
  bool,
  date,
  hhmm,
  isRow,
  mealFrom,
  nullableDate,
  nullableStr,
  oneOf,
  PERIODS,
  PRIORITIES,
  str,
  type Row,
} from './row-guards';

function slotFromEntry(entry: unknown): TimingSlot | null {
  if (!isRow(entry)) return null;
  const id = str(entry, 'id');
  if (!id) return null;
  if (entry.kind === 'clock') {
    const time = hhmm(entry.clock_time);
    return time ? { id, timing: { kind: 'fixed', time } } : null;
  }
  const window = entry.kind === 'window' ? oneOf(entry.window_name, PERIODS) : undefined;
  return window ? { id, timing: { kind: 'window', window } } : null;
}

function stepFromRow(row: unknown): (TaperStep & { index: number }) | null {
  if (!isRow(row)) return null;
  const id = str(row, 'id');
  const dosage = str(row, 'dosage');
  const startDate = str(row, 'starts_on');
  const endDate = str(row, 'ends_on');
  const index = typeof row.step_index === 'number' ? row.step_index : undefined;
  if (!id || !dosage || !startDate || !endDate || index === undefined) return null;
  return { id, dosage, startDate, endDate, index };
}

function sortSlots(slots: TimingSlot[]): TimingSlot[] {
  const key = (s: TimingSlot) =>
    s.timing.kind === 'fixed' ? `0${s.timing.time}` : `1${PERIODS.indexOf(s.timing.window)}`;
  return [...slots].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** The latest regimen from the current rows (used only when there is no history). */
function regimenFromRows(med: Row, entries: unknown[], steps: unknown[]): Regimen | null {
  if (med.is_as_needed === true) return { type: 'asNeeded' };
  if (med.regimen_type === 'interval') {
    const hours = med.interval_hours;
    const first = hhmm(med.interval_anchor_time);
    if ((hours !== 4 && hours !== 6 && hours !== 8) || !first) return null;
    return { type: 'interval', intervalHours: hours, firstDoseTime: first };
  }
  const parsedSlots = entries.map(slotFromEntry);
  if (parsedSlots.some((s) => s === null)) return null;
  const slots = sortSlots(parsedSlots as TimingSlot[]);
  if (med.regimen_type === 'daily') return { type: 'daily', slots };
  if (med.regimen_type === 'alternate_day') {
    const startDate = str(med, 'starts_on');
    return startDate ? { type: 'alternateDay', startDate, slots } : null;
  }
  if (med.regimen_type !== 'tapering') return null;
  const parsedSteps = steps.map(stepFromRow);
  if (parsedSteps.some((s) => s === null)) return null;
  const ordered = [...(parsedSteps as (TaperStep & { index: number })[])].sort(
    (a, b) => a.index - b.index,
  );
  return {
    type: 'tapering',
    steps: ordered.map(({ id, dosage, startDate, endDate }) => ({ id, dosage, startDate, endDate })),
    slots,
  };
}

function versionFromRow(row: unknown): RegimenVersion | null {
  if (!isRow(row)) return null;
  const id = str(row, 'id');
  const effectiveFrom = date(row, 'effective_from');
  const priority = oneOf(row.priority, PRIORITIES);
  const regimen = parseRegimen(row.regimen);
  if (!id || !effectiveFrom || !priority || !regimen) return null;
  return { id, effectiveFrom: effectiveFrom.toISOString(), priority, regimen };
}

function versionsFor(med: Row, entries: unknown[], steps: unknown[], versions: unknown[]) {
  if (versions.length === 0) {
    // Legacy rows with no history: one version from the current rows, from creation.
    const regimen = regimenFromRows(med, entries, steps);
    const createdAt = date(med, 'created_at');
    const priority = oneOf(med.priority, PRIORITIES);
    if (!regimen || !createdAt || !priority) return null;
    return [{ id: `${String(med.id)}-legacy`, effectiveFrom: createdAt.toISOString(), priority, regimen }];
  }
  const parsed = versions.map(versionFromRow);
  if (parsed.some((v) => v === null)) return null;
  return [...(parsed as RegimenVersion[])].sort(
    (a, b) => new Date(a.effectiveFrom).getTime() - new Date(b.effectiveFrom).getTime(),
  );
}

/** A medications row with its schedule rows and history, as a Medicine. Null when invalid. */
export function medicineFromRows(
  med: unknown,
  entries: unknown[],
  steps: unknown[],
  versions: unknown[],
): Medicine | null {
  if (!isRow(med)) return null;
  const id = str(med, 'id');
  const accountId = str(med, 'owner_id');
  const name = str(med, 'name');
  const dosage = str(med, 'dosage');
  const form = nullableStr(med, 'form');
  const mealRelation = mealFrom(med.meal_requirement);
  const createdAt = date(med, 'created_at');
  const stoppedAt = nullableDate(med, 'stopped_at');
  if (!id || !accountId || !name || !dosage || form === undefined || !mealRelation) return null;
  if (!createdAt || stoppedAt === undefined || bool(med, 'is_as_needed') === undefined) return null;
  const history = versionsFor(med, entries, steps, versions);
  if (!history || history.length === 0) return null;
  return {
    id,
    accountId,
    name,
    dosage,
    form: form ?? '',
    mealRelation,
    createdAt: createdAt.toISOString(),
    stoppedAt: stoppedAt ? stoppedAt.toISOString() : null,
    versions: history,
  };
}

/** A row from the embedded select (medications + children), as a Medicine. */
export function medicineFromEmbedded(row: unknown): Medicine | null {
  if (!isRow(row)) return null;
  const list = (key: string) => (Array.isArray(row[key]) ? (row[key] as unknown[]) : null);
  const entries = list('schedule_entries');
  const steps = list('regimen_steps');
  const versions = list('medication_regimen_versions');
  if (!entries || !steps || !versions) return null;
  return medicineFromRows(row, entries, steps, versions);
}
