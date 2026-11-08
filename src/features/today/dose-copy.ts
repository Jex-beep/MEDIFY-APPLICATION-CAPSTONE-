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

/**
 * "2 mg tablet" (number and unit never split across lines). The form is lowercased, as on the
 * Medicines list, because the add form keeps it as typed ("Tablet").
 */
export function strength(dose: DoseView): string {
  const dosage = keepUnitTogether(dose.medication.dosage);
  const form = dose.medication.form.trim().toLowerCase();
  return form ? `${dosage} ${form}` : dosage;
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

function isLateWaiting(dose: DoseView, now: Date): boolean {
  return dose.lateOpensAt !== undefined && now.getTime() < dose.lateOpensAt.getTime();
}

/**
 * "I took this late" is offered before the late deadline, once any guard on the same medicine
 * has ended (D14), and only while the medicine is still taken (a stopped one cannot record).
 */
export function canConfirmLate(dose: DoseView, now: Date): boolean {
  return (
    dose.state === 'notConfirmed' &&
    dose.medication.isActive &&
    dose.lateDeadline !== undefined &&
    now.getTime() < dose.lateDeadline.getTime() &&
    !isLateWaiting(dose, now)
  );
}

/**
 * "You can confirm this from 1:00 pm." while a guard holds back a late confirmation that will
 * still be possible afterwards; null otherwise (including a guard that outlasts the deadline).
 */
export function lateWaitText(dose: DoseView, now: Date): string | null {
  if (dose.state !== 'notConfirmed' || !dose.medication.isActive) return null;
  if (!dose.lateOpensAt || !dose.lateDeadline || !isLateWaiting(dose, now)) return null;
  if (dose.lateOpensAt.getTime() >= dose.lateDeadline.getTime()) return null;
  return `You can confirm this from ${formatTime(dose.lateOpensAt)}.`;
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
