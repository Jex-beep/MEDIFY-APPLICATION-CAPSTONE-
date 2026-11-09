import type { DoseEvent, DoseSchedule, Medication } from '@/data/types';

import {
  deriveState,
  effectiveEvent,
  endOfDay,
  GRACE_MINUTES,
  graceEndsAt,
  guardIntervalMs,
  lateDeadline,
  opensAt,
  periodOf,
  scheduledAtFor,
  startOfDay,
} from './dose-rules';

const DAY = new Date(2026, 8, 16);
const at = (h: number, m = 0) => new Date(2026, 8, 16, h, m);
const MIN = 60 * 1000;

const med = (overrides: Partial<Medication> = {}): Medication => ({
  id: 'med-a',
  accountId: 'acc',
  name: 'Metformin',
  dosage: '500 mg',
  form: 'tablet',
  regimenType: 'daily',
  priority: 'high',
  mealRelation: 'beforeMeal',
  isAsNeeded: false,
  isActive: true,
  ...overrides,
});

const fixed = (time: string, id = 'sch-1', medicationId = 'med-a'): DoseSchedule => ({
  id,
  medicationId,
  timing: { kind: 'fixed', time },
});

const windowed = (window: 'morning' | 'afternoon' | 'evening'): DoseSchedule => ({
  id: 'sch-w',
  medicationId: 'med-a',
  timing: { kind: 'window', window },
});

const event = (status: DoseEvent['status'], recordedAt: Date, id = 'e1'): DoseEvent => ({
  id,
  medicationId: 'med-a',
  scheduleId: 'sch-1',
  scheduledFor: at(7).toISOString(),
  status,
  recordedAt: recordedAt.toISOString(),
});

describe('grace and opening', () => {
  it('uses FR-31 grace minutes', () => {
    expect(GRACE_MINUTES).toEqual({ high: 15, medium: 30, low: 60 });
  });

  it('opens a fixed dose 60 minutes early', () => {
    expect(opensAt(fixed('07:30'), DAY)).toEqual(at(6, 30));
  });

  it('opens a window dose at the window start', () => {
    expect(opensAt(windowed('afternoon'), DAY)).toEqual(at(11));
  });

  it('ends grace after the fixed time or the window end', () => {
    expect(graceEndsAt(fixed('07:30'), DAY, 'high')).toEqual(at(7, 45));
    expect(graceEndsAt(fixed('07:30'), DAY, 'low')).toEqual(at(8, 30));
    expect(graceEndsAt(windowed('morning'), DAY, 'medium')).toEqual(at(11, 30));
  });

  it('schedules window doses at the window start', () => {
    expect(scheduledAtFor(windowed('evening'), DAY)).toEqual(at(17));
  });

  it('rejects malformed times', () => {
    expect(() => opensAt(fixed('7:30'), DAY)).toThrow();
  });
});

describe('periodOf', () => {
  it.each([
    [5, 0, 'morning'],
    [10, 59, 'morning'],
    [11, 0, 'afternoon'],
    [16, 59, 'afternoon'],
    [17, 0, 'evening'],
    [23, 0, 'evening'],
  ])('%i:%i is %s', (h, m, expected) => {
    expect(periodOf(at(h, m))).toBe(expected);
  });
});

describe('guardIntervalMs', () => {
  it('is two hours when there is no next dose', () => {
    expect(guardIntervalMs(at(7), null)).toBe(120 * MIN);
  });

  it('is half the scheduled interval when that is shorter than two hours', () => {
    expect(guardIntervalMs(at(7), at(9))).toBe(60 * MIN);
  });

  it('caps at two hours', () => {
    expect(guardIntervalMs(at(7), at(12))).toBe(120 * MIN);
  });

  it('uses the scheduled times, not the confirmation time', () => {
    // A late confirmation at 11:50 of the 07:00 dose, next dose 12:00: still two hours.
    expect(guardIntervalMs(at(7), at(12))).toBe(120 * MIN);
    expect(guardIntervalMs(at(8), at(9))).toBe(30 * MIN);
  });

  it('never goes negative', () => {
    expect(guardIntervalMs(at(10), at(9))).toBe(0);
  });
});

describe('lateDeadline', () => {
  it('is the next scheduled dose when there is one today', () => {
    expect(lateDeadline(at(19), DAY)).toEqual(at(19));
  });

  it('is the end of the day otherwise', () => {
    expect(lateDeadline(null, DAY)).toEqual(endOfDay(DAY));
    expect(lateDeadline(new Date(2026, 8, 17, 7), DAY)).toEqual(endOfDay(DAY));
  });

  it('has a start of day helper', () => {
    expect(startOfDay(at(13, 20))).toEqual(DAY);
  });
});

describe('effectiveEvent', () => {
  it('cancels the latest event with a withdrawal', () => {
    const events = [event('confirmed', at(7, 5), 'e1'), event('withdrawn', at(7, 6), 'e2')];
    expect(effectiveEvent(events)).toBeUndefined();
  });

  it('keeps an earlier event standing after a withdrawal', () => {
    const events = [
      event('notConfirmed', at(7, 15), 'e1'),
      event('confirmedLate', at(8), 'e2'),
      event('withdrawn', at(8, 1), 'e3'),
    ];
    expect(effectiveEvent(events)?.status).toBe('notConfirmed');
  });
});

describe('deriveState', () => {
  const base = {
    schedule: fixed('07:30'),
    medication: med(),
    day: DAY,
    nextScheduledAt: null,
    companionActiveSince: at(0),
  };

  it('is notYetOpen before the opening time', () => {
    expect(deriveState({ ...base, now: at(6, 29) }).state).toBe('notYetOpen');
  });

  it('is due once open', () => {
    expect(deriveState({ ...base, now: at(6, 30) }).state).toBe('due');
  });

  it('is notConfirmed after grace with the grace end as notification time', () => {
    const result = deriveState({ ...base, now: at(7, 45) });
    expect(result.state).toBe('notConfirmed');
    expect(result.companionNotifiedAt).toEqual(at(7, 45));
    expect(result.lateDeadline).toEqual(endOfDay(DAY));
  });

  describe('the companion claim (it-4 D12)', () => {
    it('is absent with no active companion', () => {
      const result = deriveState({ ...base, companionActiveSince: undefined, now: at(7, 45) });
      expect(result.state).toBe('notConfirmed');
      expect(result.companionNotifiedAt).toBeUndefined();
      const late = deriveState({
        ...base,
        companionActiveSince: undefined,
        latestEvent: event('confirmedLate', at(9)),
        now: at(10),
      });
      expect(late.companionNotifiedAt).toBeUndefined();
    });

    it('is absent when grace ended before the companion became active', () => {
      const result = deriveState({ ...base, companionActiveSince: at(7, 46), now: at(8) });
      expect(result.companionNotifiedAt).toBeUndefined();
      const fromEvent = deriveState({
        ...base,
        companionActiveSince: at(7, 46),
        latestEvent: event('notConfirmed', at(7, 50)),
        now: at(8),
      });
      expect(fromEvent.companionNotifiedAt).toBeUndefined();
    });

    it('is present when the companion was active by the end of grace', () => {
      expect(deriveState({ ...base, companionActiveSince: at(7, 45), now: at(8) }).companionNotifiedAt).toEqual(
        at(7, 45),
      );
    });
  });

  it('is loggedRecently inside the guard and confirmed after it', () => {
    const latestEvent = event('confirmed', at(7, 32));
    const inside = deriveState({ ...base, latestEvent, now: at(9, 31) });
    expect(inside.state).toBe('loggedRecently');
    expect(inside.guardEndsAt).toEqual(at(9, 32));
    expect(deriveState({ ...base, latestEvent, now: at(9, 32) }).state).toBe('confirmed');
  });

  it('runs the guard from the confirmation with a length from the schedule', () => {
    // Scheduled 07:00, next 09:00 → 60 min guard; confirmed 07:05 → ends 08:05.
    const result = deriveState({
      ...base,
      schedule: fixed('07:00'),
      nextScheduledAt: at(9),
      latestEvent: event('confirmed', at(7, 5)),
      now: at(8),
    });
    expect(result.state).toBe('loggedRecently');
    expect(result.guardEndsAt).toEqual(at(8, 5));
  });

  it('is skipped, confirmedLate or notConfirmed from events', () => {
    expect(deriveState({ ...base, latestEvent: event('skipped', at(7)), now: at(8) }).state).toBe(
      'skipped',
    );
    expect(
      deriveState({ ...base, latestEvent: event('confirmedLate', at(9)), now: at(10) }).state,
    ).toBe('confirmedLate');
    const nc = deriveState({ ...base, latestEvent: event('notConfirmed', at(7, 50)), now: at(8) });
    expect(nc.state).toBe('notConfirmed');
    expect(nc.companionNotifiedAt).toEqual(at(7, 50));
  });

  it('is guardBlocked while the same medicine is guarded', () => {
    const result = deriveState({
      ...base,
      now: at(7),
      previousConfirmationOfSameMed: { loggedAt: at(6, 50), guardEndsAt: at(8, 50) },
    });
    expect(result.state).toBe('guardBlocked');
    expect(result.blockedByLoggedAt).toEqual(at(6, 50));
  });

  it('is due again once the guard is over', () => {
    const result = deriveState({
      ...base,
      now: at(7, 10),
      previousConfirmationOfSameMed: { loggedAt: at(6), guardEndsAt: at(7) },
    });
    expect(result.state).toBe('due');
  });

  it('lets grace expiry win over the guard', () => {
    const result = deriveState({
      ...base,
      now: at(8),
      previousConfirmationOfSameMed: { loggedAt: at(7, 50), guardEndsAt: at(9, 50) },
    });
    expect(result.state).toBe('notConfirmed');
  });

  describe('after an undone confirmation', () => {
    const undone = { ...base, nextScheduledAt: at(12), hasWithdrawnConfirmation: true };

    it('stays due past grace without alerting the companion', () => {
      const result = deriveState({ ...undone, now: at(9) });
      expect(result.state).toBe('due');
      expect(result.companionNotifiedAt).toBeUndefined();
    });

    it('is guardBlocked while the same medicine is guarded', () => {
      const result = deriveState({
        ...undone,
        now: at(9),
        previousConfirmationOfSameMed: { loggedAt: at(8, 50), guardEndsAt: at(10, 50) },
      });
      expect(result.state).toBe('guardBlocked');
    });

    it('is notConfirmed past the late deadline with no alert and no late button', () => {
      const result = deriveState({ ...undone, now: at(12) });
      expect(result.state).toBe('notConfirmed');
      expect(result.companionNotifiedAt).toBeUndefined();
      expect(result.lateDeadline).toBeUndefined();
    });
  });

  it('treats a withdrawn latest event as no event', () => {
    const result = deriveState({ ...base, latestEvent: event('withdrawn', at(7)), now: at(7) });
    expect(result.state).toBe('due');
  });
});

describe('late confirmation while a guard runs (D14)', () => {
  const guard = { loggedAt: at(11), guardEndsAt: at(13) };
  const base = { schedule: fixed('07:00'), medication: med(), day: DAY, nextScheduledAt: at(12) };

  it('sets lateOpensAt on a not-confirmed dose while the guard is active', () => {
    const derived = deriveState({ ...base, now: at(11, 10), previousConfirmationOfSameMed: guard });
    expect(derived.state).toBe('notConfirmed');
    expect(derived.lateOpensAt).toEqual(at(13));
    const recorded = deriveState({
      ...base,
      now: at(11, 10),
      latestEvent: event('notConfirmed', at(7, 15)),
      previousConfirmationOfSameMed: guard,
    });
    expect(recorded.lateOpensAt).toEqual(at(13));
  });

  it('leaves lateOpensAt unset without an active guard', () => {
    expect(deriveState({ ...base, now: at(11, 10) }).lateOpensAt).toBeUndefined();
    const ended = deriveState({ ...base, now: at(13, 5), previousConfirmationOfSameMed: guard });
    expect(ended.lateOpensAt).toBeUndefined();
  });
});
