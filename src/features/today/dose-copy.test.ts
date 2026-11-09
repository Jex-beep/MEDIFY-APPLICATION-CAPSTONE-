import type { DoseView } from '@/data/types';

import { canConfirmLate, lateWaitText, strength } from './dose-copy';
import { nextBoundary } from './use-today';

const at = (h: number, m = 0) => new Date(2026, 8, 16, h, m);

function dose(overrides: Partial<DoseView> = {}): DoseView {
  return {
    id: 'a1@2026-09-16',
    medication: {
      id: 'a',
      accountId: 'acc',
      name: 'Metformin',
      dosage: '500 mg',
      form: 'tablet',
      regimenType: 'daily',
      priority: 'high',
      mealRelation: 'none',
      isAsNeeded: false,
      isActive: true,
    },
    schedule: { id: 'a1', medicationId: 'a', timing: { kind: 'fixed', time: '07:00' } },
    scheduledAt: at(7),
    period: 'morning',
    mealRelation: 'none',
    state: 'notConfirmed',
    opensAt: at(6),
    graceEndsAt: at(7, 15),
    lateDeadline: at(12),
    ...overrides,
  };
}

describe('late confirmation copy (D14)', () => {
  it('offers "I took this late" only after the guard ends', () => {
    const waiting = dose({ lateOpensAt: at(11, 30) });
    expect(canConfirmLate(waiting, at(11, 10))).toBe(false);
    expect(lateWaitText(waiting, at(11, 10))).toBe('You can confirm this from 11:30 am.');
    expect(canConfirmLate(waiting, at(11, 30))).toBe(true);
    expect(lateWaitText(waiting, at(11, 30))).toBeNull();
  });

  it('shows neither button nor text when the guard outlasts the deadline', () => {
    const late = dose({ lateOpensAt: at(13) });
    expect(canConfirmLate(late, at(11, 10))).toBe(false);
    expect(lateWaitText(late, at(11, 10))).toBeNull();
  });

  it('allows a late confirmation without a guard, but not for a stopped medicine', () => {
    expect(canConfirmLate(dose(), at(9))).toBe(true);
    expect(lateWaitText(dose(), at(9))).toBeNull();
    const stopped = dose({ medication: { ...dose().medication, isActive: false } });
    expect(canConfirmLate(stopped, at(9))).toBe(false);
    expect(lateWaitText({ ...stopped, lateOpensAt: at(10) }, at(9))).toBeNull();
    expect(lateWaitText(dose({ state: 'due', lateOpensAt: at(10) }), at(9))).toBeNull();
  });
});

describe('nextBoundary', () => {
  it('finds the earliest future opening, guard end or late opening', () => {
    const doses = [dose({ opensAt: at(6), guardEndsAt: at(9) }), dose({ lateOpensAt: at(8, 30) })];
    expect(nextBoundary(doses, at(8))).toEqual(at(8, 30));
    expect(nextBoundary(doses, at(13))).toBeNull();
  });

  it('includes the grace end and the late deadline, where server states change (it-3 D14)', () => {
    const doses = [dose({ opensAt: at(6), graceEndsAt: at(7, 15), lateDeadline: at(12) })];
    expect(nextBoundary(doses, at(7))).toEqual(at(7, 15));
    expect(nextBoundary(doses, at(10))).toEqual(at(12));
  });
});

describe('strength', () => {
  it('lowercases the form as typed, like the Medicines list', () => {
    const typed = dose({ medication: { ...dose().medication, dosage: '50 mg', form: ' Tablet ' } });
    expect(strength(typed)).toBe('50 mg tablet');
    const none = dose({ medication: { ...dose().medication, dosage: '1 sachet', form: '' } });
    expect(strength(none)).toBe('1 sachet');
  });
});
