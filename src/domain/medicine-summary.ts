import type { Medicine, PeriodOfDay, Priority, Regimen, TimingSlot } from '@/data/types';
import { daysBetween, formatShortDate, formatWeekdayDayMonth, fromDayKey, toDayKey } from '@/lib/dates';
import { formatTime } from '@/lib/format';
import { formatHHmm } from '@/lib/time-input';

import { PERIOD_ORDER } from './dose-rules';
import { joinList } from './medicine-draft';

const PERIOD_WORDS: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
};

const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

export function priorityLabel(priority: Priority): string {
  return PRIORITY_LABELS[priority];
}

/** "at 8:00 am and 9:00 pm" or "in the morning and evening". */
function slotsPhrase(slots: readonly TimingSlot[]): string {
  const times = slots
    .flatMap((s) => (s.timing.kind === 'fixed' ? [s.timing.time] : []))
    .sort()
    .map(formatHHmm);
  const windows = PERIOD_ORDER.filter((p) =>
    slots.some((s) => s.timing.kind === 'window' && s.timing.window === p),
  ).map((p) => PERIOD_WORDS[p]);
  const parts = [
    times.length > 0 ? `at ${joinList(times)}` : null,
    windows.length > 0 ? `in the ${joinList(windows)}` : null,
  ].filter((p): p is string => p !== null);
  return parts.join(' and ');
}

function taperPhrase(regimen: Extract<Regimen, { type: 'tapering' }>, now: Date): string {
  const key = toDayKey(now);
  const current = regimen.steps.find((s) => s.startDate <= key && key <= s.endDate);
  if (current) {
    return `Reducing dose, now ${current.dosage} until ${formatShortDate(fromDayKey(current.endDate))}`;
  }
  const upcoming = regimen.steps.find((s) => s.startDate > key);
  if (upcoming) return `Reducing dose, starts ${formatShortDate(fromDayKey(upcoming.startDate))}`;
  const last = regimen.steps[regimen.steps.length - 1];
  return last
    ? `Reducing dose, finished ${formatShortDate(fromDayKey(last.endDate))}`
    : 'Reducing dose';
}

function regimenPhrase(regimen: Regimen, now: Date): string {
  switch (regimen.type) {
    case 'daily':
      return `Every day ${slotsPhrase(regimen.slots)}`;
    case 'alternateDay':
      return `Every other day ${slotsPhrase(regimen.slots)}, starting ${formatShortDate(
        fromDayKey(regimen.startDate),
      )}`;
    case 'tapering':
      return taperPhrase(regimen, now);
    case 'interval':
      return `Every ${regimen.intervalHours} hours from ${formatHHmm(regimen.firstDoseTime)}`;
    case 'asNeeded':
      return 'Only when needed';
  }
}

/**
 * The schedule line on a medicine card (D11), e.g. "Every day at 8:00 am and 9:00 pm".
 * Describes the version in effect now; a version that starts later adds
 * " (new times from tomorrow)".
 */
export function medicineSummary(medicine: Medicine, now: Date): string {
  const nowMs = now.getTime();
  const current =
    [...medicine.versions].reverse().find((v) => new Date(v.effectiveFrom).getTime() <= nowMs) ??
    medicine.versions[0];
  const hasPending = medicine.versions.some((v) => new Date(v.effectiveFrom).getTime() > nowMs);
  const phrase = regimenPhrase(current.regimen, now);
  return hasPending ? `${phrase} (new times from tomorrow)` : phrase;
}

/**
 * When the first (or next) dose is: "today at 8:00 pm", "tomorrow at 8:00 am",
 * "on Wednesday, 1 October at 8:00 am". A dose whose window is already open is "today, now".
 */
export function firstDoseText(nextDoseAt: Date, now: Date): string {
  const days = daysBetween(now, nextDoseAt);
  if (days <= 0 && nextDoseAt.getTime() <= now.getTime()) return 'today, now';
  const at = formatTime(nextDoseAt);
  if (days <= 0) return `today at ${at}`;
  if (days === 1) return `tomorrow at ${at}`;
  return `on ${formatWeekdayDayMonth(nextDoseAt)} at ${at}`;
}
