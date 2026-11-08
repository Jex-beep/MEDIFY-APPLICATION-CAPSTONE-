import type { DoseCardState, DoseView, MealRelation, PeriodOfDay } from '@/data/types';

import { buildTodayView, countByBucket, mealCounts, predictedUndoUntil } from './today';

let seq = 0;
function dose(
  state: DoseCardState,
  period: PeriodOfDay,
  hour: number,
  mealRelation: MealRelation = 'none',
  name = `Med ${++seq}`,
): DoseView {
  const scheduledAt = new Date(2026, 8, 16, hour);
  return {
    id: `${name}-${hour}`,
    medication: {
      id: name,
      accountId: 'acc',
      name,
      dosage: '5 mg',
      form: 'tablet',
      regimenType: 'daily',
      priority: 'medium',
      mealRelation,
      isAsNeeded: false,
      isActive: true,
    },
    schedule: { id: `s-${name}`, medicationId: name, timing: { kind: 'fixed', time: '07:00' } },
    scheduledAt,
    period,
    mealRelation,
    state,
    opensAt: scheduledAt,
    graceEndsAt: scheduledAt,
  };
}

const morning = [
  dose('loggedRecently', 'morning', 7, 'beforeMeal', 'Losartan'),
  dose('due', 'morning', 7, 'beforeMeal', 'Glimepiride'),
  dose('notYetOpen', 'morning', 8, 'afterMeal', 'Amlodipine'),
];
const afternoon = [
  dose('notYetOpen', 'afternoon', 12, 'beforeMeal'),
  dose('notYetOpen', 'afternoon', 13, 'afterMeal'),
  dose('notYetOpen', 'afternoon', 13, 'afterMeal'),
];
const evening = [dose('confirmed', 'evening', 18), dose('skipped', 'evening', 19)];
const notConfirmed = dose('notConfirmed', 'afternoon', 14);

describe('countByBucket', () => {
  it('counts to take, taken and not confirmed, ignoring skipped', () => {
    expect(countByBucket([...morning, ...afternoon, ...evening, notConfirmed])).toEqual({
      toTake: 5,
      taken: 2,
      notConfirmed: 1,
    });
  });

  it('counts guardBlocked as to take and confirmedLate as taken', () => {
    expect(
      countByBucket([dose('guardBlocked', 'morning', 9), dose('confirmedLate', 'morning', 8)]),
    ).toEqual({ toTake: 1, taken: 1, notConfirmed: 0 });
  });
});

describe('buildTodayView', () => {
  it('keeps taken doses inside a visible to-take period and uses compact density', () => {
    const view = buildTodayView([...morning, ...afternoon, ...evening], 'toTake');
    expect(view.density).toBe('compact');
    expect(view.periods.map((p) => p.period)).toEqual(['morning', 'afternoon']);
    expect(view.periods[0].total).toBe(3);
    expect(view.periods[0].toTakeCount).toBe(2);
  });

  it('uses detailed density with a single visible period', () => {
    const view = buildTodayView([...evening, dose('due', 'evening', 20)], 'toTake');
    expect(view.density).toBe('detailed');
    expect(view.periods).toHaveLength(1);
    expect(view.periods[0].total).toBe(3);
  });

  it('shows only taken doses with the latest part of the day first', () => {
    const view = buildTodayView([...morning, ...evening], 'taken');
    expect(view.density).toBe('detailed');
    expect(view.periods.map((p) => p.period)).toEqual(['evening', 'morning']);
    expect(view.periods[0].mealGroups[0].doses.map((d) => d.state)).toEqual(['confirmed']);
  });

  it('shows only not-confirmed doses in time order', () => {
    const early = dose('notConfirmed', 'morning', 7);
    const view = buildTodayView([notConfirmed, ...morning, early], 'notConfirmed');
    expect(view.periods.map((p) => p.period)).toEqual(['morning', 'afternoon']);
    expect(view.periods.every((p) => p.total === 1)).toBe(true);
  });

  it('groups by meal in before, after, none order, sorted by time then name', () => {
    const doses = [
      dose('due', 'morning', 9, 'none', 'Zinc'),
      dose('due', 'morning', 8, 'afterMeal', 'B'),
      dose('due', 'morning', 8, 'afterMeal', 'A'),
      dose('due', 'morning', 7, 'afterMeal', 'C'),
      dose('due', 'morning', 7, 'beforeMeal', 'D'),
    ];
    const [period] = buildTodayView(doses, 'toTake').periods;
    expect(period.windowLabel).toBe('6:00\u00A0am to 11:00\u00A0am');
    expect(period.mealGroups.map((g) => g.label)).toEqual([
      'Before a meal',
      'After a meal',
      'No meal requirement',
    ]);
    expect(period.mealGroups[1].doses.map((d) => d.medication.name)).toEqual(['C', 'A', 'B']);
  });

  it('returns no periods when nothing matches', () => {
    expect(buildTodayView(evening, 'notConfirmed').periods).toEqual([]);
  });
});

describe('predictedUndoUntil', () => {
  it('is null when Undo would last the full two hours', () => {
    const only = dose('due', 'morning', 7, 'none', 'Solo');
    expect(predictedUndoUntil([only], only, new Date(2026, 8, 16, 7))).toBeNull();
  });

  it('is half the time to the next dose of the same medicine when shorter', () => {
    const first = dose('due', 'morning', 7, 'none', 'Twice');
    const second = { ...first, id: 'twice-9', scheduledAt: new Date(2026, 8, 16, 9) };
    const other = dose('due', 'morning', 8, 'none', 'Other');
    expect(predictedUndoUntil([second, other, first], first, new Date(2026, 8, 16, 7))).toEqual(
      new Date(2026, 8, 16, 8),
    );
  });
});

describe('mealCounts', () => {
  it('counts to-take doses per meal for collapsed chips', () => {
    const [, period] = buildTodayView([...morning, ...afternoon], 'toTake').periods;
    expect(mealCounts(period)).toEqual([
      { meal: 'beforeMeal', count: 1 },
      { meal: 'afterMeal', count: 2 },
    ]);
  });
});
