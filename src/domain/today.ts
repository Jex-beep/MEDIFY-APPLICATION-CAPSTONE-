import type { DoseCardState, DoseView, MealRelation, PeriodOfDay } from '@/data/types';
import { formatWindow } from '@/lib/format';

import { guardIntervalMs, MAX_GUARD_MS, PERIOD_ORDER, WINDOWS } from './dose-rules';

export type TodayFilter = 'toTake' | 'taken' | 'notConfirmed';
export type Bucket = TodayFilter | 'none';

const BUCKET_BY_STATE: Readonly<Record<DoseCardState, Bucket>> = {
  notYetOpen: 'toTake',
  due: 'toTake',
  guardBlocked: 'toTake',
  loggedRecently: 'taken',
  confirmed: 'taken',
  confirmedLate: 'taken',
  notConfirmed: 'notConfirmed',
  // Skipped doses are in no counter (D3).
  skipped: 'none',
};

export function bucketOf(state: DoseCardState): Bucket {
  return BUCKET_BY_STATE[state];
}

export interface TodayCounts {
  toTake: number;
  taken: number;
  notConfirmed: number;
}

export function countByBucket(doses: readonly DoseView[]): TodayCounts {
  return doses.reduce<TodayCounts>(
    (counts, dose) => {
      const bucket = bucketOf(dose.state);
      return bucket === 'none' ? counts : { ...counts, [bucket]: counts[bucket] + 1 };
    },
    { toTake: 0, taken: 0, notConfirmed: 0 },
  );
}

export const MEAL_ORDER: readonly MealRelation[] = ['beforeMeal', 'afterMeal', 'none'];

export const MEAL_LABELS: Readonly<Record<MealRelation, string>> = {
  beforeMeal: 'Before a meal',
  afterMeal: 'After a meal',
  none: 'No meal requirement',
};

export interface MealGroupView {
  meal: MealRelation;
  label: string;
  doses: DoseView[];
}

export interface PeriodView {
  period: PeriodOfDay;
  /** "6:00 am to 11:00 am" */
  windowLabel: string;
  /** Doses shown in this part of the day. */
  total: number;
  toTakeCount: number;
  mealGroups: MealGroupView[];
}

export type Density = 'compact' | 'detailed';

export interface TodayView {
  periods: PeriodView[];
  density: Density;
}

function byTimeThenName(a: DoseView, b: DoseView): number {
  const diff = a.scheduledAt.getTime() - b.scheduledAt.getTime();
  return diff !== 0 ? diff : a.medication.name.localeCompare(b.medication.name);
}

function groupByMeal(doses: readonly DoseView[]): MealGroupView[] {
  return MEAL_ORDER.map((meal) => ({
    meal,
    label: MEAL_LABELS[meal],
    doses: doses.filter((d) => d.mealRelation === meal).sort(byTimeThenName),
  })).filter((group) => group.doses.length > 0);
}

function buildPeriod(period: PeriodOfDay, doses: readonly DoseView[]): PeriodView {
  return {
    period,
    windowLabel: formatWindow(WINDOWS[period]),
    total: doses.length,
    toTakeCount: doses.filter((d) => bucketOf(d.state) === 'toTake').length,
    mealGroups: groupByMeal(doses),
  };
}

function dosesIn(doses: readonly DoseView[], period: PeriodOfDay): DoseView[] {
  return doses.filter((d) => d.period === period);
}

/**
 * Groups the day's doses for the selected filter (D3) and picks the layout density (D4).
 * - toTake: every part of the day with at least one to-take dose, showing all its doses.
 * - taken: only taken doses, latest part of the day first.
 * - notConfirmed: only not-confirmed doses, in time order.
 */
export function buildTodayView(doses: readonly DoseView[], filter: TodayFilter): TodayView {
  if (filter === 'toTake') {
    const periods = PERIOD_ORDER.map((p) => buildPeriod(p, dosesIn(doses, p))).filter(
      (p) => p.toTakeCount > 0,
    );
    return { periods, density: periods.length >= 2 ? 'compact' : 'detailed' };
  }

  const matching = doses.filter((d) => bucketOf(d.state) === filter);
  const order = filter === 'taken' ? [...PERIOD_ORDER].reverse() : PERIOD_ORDER;
  const periods = order
    .map((p) => buildPeriod(p, dosesIn(matching, p)))
    .filter((p) => p.total > 0);
  return { periods, density: 'detailed' };
}

/**
 * When Undo would stop being available if `dose` were confirmed at `now`, or null when
 * that is the full two hours (used for the confirm prompt's wording).
 */
export function predictedUndoUntil(
  doses: readonly DoseView[],
  dose: DoseView,
  now: Date,
): Date | null {
  const next = doses
    .filter(
      (d) =>
        d.medication.id === dose.medication.id &&
        d.scheduledAt.getTime() > dose.scheduledAt.getTime(),
    )
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())[0];
  const interval = guardIntervalMs(dose.scheduledAt, next ? next.scheduledAt : null);
  return interval < MAX_GUARD_MS ? new Date(now.getTime() + interval) : null;
}

/** Count of to-take doses per meal relation, for collapsed section chips (171). */
export function mealCounts(period: PeriodView): { meal: MealRelation; count: number }[] {
  return period.mealGroups
    .map((group) => ({
      meal: group.meal,
      count: group.doses.filter((d) => bucketOf(d.state) === 'toTake').length,
    }))
    .filter((entry) => entry.count > 0);
}
