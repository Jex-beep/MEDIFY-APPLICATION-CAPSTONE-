import type { ChipTone } from '@/components/ui/Chip';
import type { DoseView, MealRelation, PeriodOfDay } from '@/data/types';
import { MAX_GUARD_MS, WINDOWS } from '@/domain/dose-rules';
import { formatMinutes, formatTime, keepUnitTogether } from '@/lib/format';

export const PERIOD_NAMES: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

const MEAL_PHRASES: Readonly<Record<MealRelation, string | null>> = {
  beforeMeal: 'before a meal',
  afterMeal: 'after a meal',
  none: null,
};

/** "1 before a meal", "2 after a meal", "1 with no meal requirement". */
export function mealCountLabel(meal: MealRelation, count: number): string {
  return `${count} ${MEAL_PHRASES[meal] ?? 'with no meal requirement'}`;
}

/** "Before a meal" chip text, or null when there is no requirement. */
export function mealChipLabel(meal: MealRelation): string | null {
  const phrase = MEAL_PHRASES[meal];
  return phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : null;
}

/** "Glimepiride 2 mg tablet" (number and unit never split across lines) */
export function fullName(dose: DoseView): string {
  return `${dose.medication.name} ${strength(dose)}`;
}

/** "2 mg tablet" (number and unit never split across lines) */
export function strength(dose: DoseView): string {
  return `${keepUnitTogether(dose.medication.dosage)} ${dose.medication.form}`;
}

/** "2 mg tablet, before a meal" */
export function doseSummary(dose: DoseView): string {
  const phrase = MEAL_PHRASES[dose.mealRelation];
  return phrase ? `${strength(dose)}, ${phrase}` : strength(dose);
}

/** "I took Glimepiride 2 mg tablet, due 7:30 am" style labels for screen readers. */
export function actionLabel(verb: string, dose: DoseView): string {
  return `${verb} ${fullName(dose)}, due ${formatTime(dose.scheduledAt)}`;
}

/** "I took Losartan 50 mg tablet late, scheduled at 2:00 pm" */
export function lateLabel(dose: DoseView): string {
  return `I took ${fullName(dose)} late, scheduled at ${formatTime(dose.scheduledAt)}`;
}

/** "5:00 pm – 10:00 pm" */
export function windowRange(period: PeriodOfDay): string {
  const w = WINDOWS[period];
  return `${formatMinutes(w.startMinutes)} – ${formatMinutes(w.endMinutes)}`;
}

/** "Available for two hours." or "Available until 8:30 am." */
export function undoAvailability(dose: DoseView): string {
  if (!dose.loggedAt || !dose.guardEndsAt) return 'Available for two hours.';
  const length = dose.guardEndsAt.getTime() - dose.loggedAt.getTime();
  return length >= MAX_GUARD_MS
    ? 'Available for two hours.'
    : `Available until ${formatTime(dose.guardEndsAt)}.`;
}

export function canConfirmLate(dose: DoseView, now: Date): boolean {
  return (
    dose.state === 'notConfirmed' &&
    dose.lateDeadline !== undefined &&
    now.getTime() < dose.lateDeadline.getTime()
  );
}

/** Status chip for compact cards (148, 171). */
export function compactChip(dose: DoseView): { label: string; tone: ChipTone } {
  const logged = dose.loggedAt ? formatTime(dose.loggedAt) : '';
  switch (dose.state) {
    case 'notYetOpen':
      return { label: `Opens ${formatTime(dose.opensAt)}`, tone: 'info' };
    case 'due':
      return { label: 'Due now', tone: 'toTake' };
    case 'guardBlocked': {
      const at = dose.blockedByLoggedAt ? formatTime(dose.blockedByLoggedAt) : '';
      return { label: `Logged at ${at}`, tone: 'neutral' };
    }
    case 'loggedRecently':
    case 'confirmed':
      return { label: `Taken ${logged}`, tone: 'taken' };
    case 'skipped':
      return { label: 'Skipped', tone: 'neutral' };
    case 'notConfirmed':
      return { label: 'Not confirmed', tone: 'alert' };
    case 'confirmedLate':
      return { label: `Taken late ${logged}`, tone: 'late' };
  }
}
