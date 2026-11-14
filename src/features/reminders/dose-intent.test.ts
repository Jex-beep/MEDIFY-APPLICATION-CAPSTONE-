import { REMINDER_COPY } from '@/domain/reminder-copy';
import { at, dose, doseId, OTHER_OWNER, OWNER } from '@/domain/reminder-test-helpers';

import {
  clearDoseIntent,
  DOSE_INTENT_TTL_MS,
  doseIntentOutcome,
  getDoseIntent,
  setDoseIntent,
  subscribeDoseIntent,
  takeDoseIntent,
} from './dose-intent';

const NOW = at(20, 5);

afterEach(() => clearDoseIntent());

describe('dose intent (it-10 D9)', () => {
  it('hands the dose to its own account once', () => {
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    expect(getDoseIntent()).not.toBeNull();
    expect(takeDoseIntent(OWNER, NOW)).toBe(doseId(1));
    expect(takeDoseIntent(OWNER, NOW)).toBeNull();
    expect(getDoseIntent()).toBeNull();
  });

  it('drops an intent meant for another account', () => {
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    expect(takeDoseIntent(OTHER_OWNER, NOW)).toBeNull();
    expect(takeDoseIntent(OWNER, NOW)).toBeNull();
  });

  it('expires, so a dialog never opens long after the tap', () => {
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    expect(takeDoseIntent(OWNER, new Date(NOW.getTime() + DOSE_INTENT_TTL_MS))).toBeNull();
  });

  it('tells its listeners, and a newer tap replaces an older one', () => {
    const listener = jest.fn();
    const stop = subscribeDoseIntent(listener);
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    setDoseIntent({ doseId: doseId(2), ownerId: OWNER }, NOW);
    clearDoseIntent();
    clearDoseIntent();
    stop();
    setDoseIntent({ doseId: doseId(3), ownerId: OWNER }, NOW);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(takeDoseIntent(OWNER, NOW)).toBe(doseId(3));
  });
});

describe('doseIntentOutcome (FR-28: the tap only opens the control)', () => {
  it('opens the confirm control for a due dose', () => {
    const due = dose({ state: 'due' });
    expect(doseIntentOutcome(due, NOW)).toEqual({ kind: 'confirm', dose: due });
  });

  it('opens the late control while a late confirmation is possible', () => {
    const late = dose({ state: 'notConfirmed', lateDeadline: at(23) });
    expect(doseIntentOutcome(late, NOW)).toEqual({ kind: 'confirmLate', dose: late });
    const closed = dose({ state: 'notConfirmed', lateDeadline: at(20) });
    expect(doseIntentOutcome(closed, NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapClosed });
    const waiting = dose({ state: 'notConfirmed', lateDeadline: at(23), lateOpensAt: at(21) });
    expect(doseIntentOutcome(waiting, NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapNotOpen });
  });

  it('only explains for a dose that is already dealt with', () => {
    for (const state of ['confirmed', 'loggedRecently', 'confirmedLate'] as const) {
      expect(doseIntentOutcome(dose({ state }), NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapAlreadyLogged });
    }
    expect(doseIntentOutcome(dose({ state: 'skipped' }), NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapSkipped });
  });

  it('only explains for a dose that cannot be confirmed yet, was stopped or is gone', () => {
    expect(doseIntentOutcome(dose({ state: 'guardBlocked' }), NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapNotOpen });
    expect(doseIntentOutcome(dose({ state: 'notYetOpen' }), NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapNotOpen });
    expect(doseIntentOutcome(dose({ state: 'due', isActive: false }), NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapClosed });
    expect(doseIntentOutcome(undefined, NOW)).toEqual({ kind: 'notice', message: REMINDER_COPY.tapGone });
  });
});
