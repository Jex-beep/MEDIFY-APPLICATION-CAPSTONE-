import { at, dose, doseId, OWNER } from './reminder-test-helpers';
import {
  REMINDER_CATCH_UP_MS,
  REMINDER_MIN_LEAD_MS,
  reminderDueAt,
  reminderFireAt,
  type IsReminded,
} from './reminder-timing';
import { desiredReminders } from './reminders';

const NOW = at(15, 58);
const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);
const never: IsReminded = () => false;
const always: IsReminded = () => true;

describe('reminderFireAt: near the due time (it-19 D3, F2)', () => {
  it('fires at the due instant when that is more than the minimum lead away', () => {
    const due = plus(NOW, 30_000);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: due }), OWNER, NOW, never)).toEqual(due);
  });

  it('never fires at or before now: a dose due within the lead fires at now + lead', () => {
    const due = plus(NOW, 1_000);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: due }), OWNER, NOW, never)).toEqual(
      plus(NOW, REMINDER_MIN_LEAD_MS),
    );
  });

  it('catches up a dose due exactly now that this phone has not reminded', () => {
    const fire = reminderFireAt(dose({ state: 'due', scheduledAt: NOW }), OWNER, NOW, never);
    expect(fire).toEqual(plus(NOW, REMINDER_MIN_LEAD_MS));
  });

  it('catches up a dose due 10 seconds ago that this phone has not reminded', () => {
    const due = plus(NOW, -10_000);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: due }), OWNER, NOW, never)).toEqual(
      plus(NOW, REMINDER_MIN_LEAD_MS),
    );
  });

  it('also catches up a window dose read just before it opened', () => {
    const due = plus(NOW, -5_000);
    const windowDose = dose({ state: 'notYetOpen', window: 'afternoon', scheduledAt: due });
    expect(reminderFireAt(windowDose, OWNER, NOW, never)).toEqual(plus(NOW, REMINDER_MIN_LEAD_MS));
  });

  it('gives none when that dose at that due time was already reminded', () => {
    const due = plus(NOW, -10_000);
    const isReminded = jest.fn<boolean, [string, Date]>(() => true);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: due }), OWNER, NOW, isReminded)).toBeNull();
    expect(isReminded).toHaveBeenCalledWith(dose().id, due);
  });

  it('asks nothing about reminders still ahead', () => {
    const isReminded = jest.fn<boolean, [string, Date]>(() => true);
    const due = plus(NOW, 60_000);
    expect(reminderFireAt(dose({ scheduledAt: due }), OWNER, NOW, isReminded)).toEqual(due);
    expect(isReminded).not.toHaveBeenCalled();
  });

  it('gives none once the catch-up time has passed', () => {
    const threeMinutesAgo = plus(NOW, -3 * 60_000);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: threeMinutesAgo }), OWNER, NOW, never)).toBeNull();
    const edge = plus(NOW, -REMINDER_CATCH_UP_MS);
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: edge }), OWNER, NOW, never)).toBeNull();
  });

  it('gives none for a handled dose, even inside the catch-up time', () => {
    expect(reminderFireAt(dose({ state: 'confirmed', scheduledAt: NOW }), OWNER, NOW, never)).toBeNull();
    expect(reminderFireAt(dose({ state: 'skipped', scheduledAt: NOW }), OWNER, NOW, never)).toBeNull();
  });

  it('is always later than now', () => {
    for (let offset = -REMINDER_CATCH_UP_MS + 1; offset <= 5_000; offset += 997) {
      const fire = reminderFireAt(dose({ state: 'due', scheduledAt: plus(NOW, offset) }), OWNER, NOW, never);
      expect(fire?.getTime()).toBeGreaterThan(NOW.getTime());
    }
  });

  it('treats a missing check as "not reminded"', () => {
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: NOW }), OWNER, NOW)).toEqual(
      plus(NOW, REMINDER_MIN_LEAD_MS),
    );
  });
});

describe('reminderFireAt: the duplicate guard (C75) keeps its rules', () => {
  it('waits for the guard to end, and catches up a guard that just ended', () => {
    const blocked = dose({ state: 'guardBlocked', scheduledAt: at(15, 50), guardEndsAt: at(16, 0), graceEndsAt: at(16, 5) });
    expect(reminderFireAt(blocked, OWNER, NOW, never)).toEqual(at(16, 0));
    const justEnded = dose({ state: 'guardBlocked', scheduledAt: at(15, 50), guardEndsAt: plus(NOW, -5_000), graceEndsAt: at(16, 5) });
    expect(reminderFireAt(justEnded, OWNER, NOW, never)).toEqual(plus(NOW, REMINDER_MIN_LEAD_MS));
    expect(reminderFireAt(justEnded, OWNER, NOW, always)).toBeNull();
  });

  it('gives none when the guard ends at or after the grace deadline', () => {
    const blocked = dose({ state: 'guardBlocked', scheduledAt: at(15, 50), guardEndsAt: at(16, 5), graceEndsAt: at(16, 5) });
    expect(reminderFireAt(blocked, OWNER, NOW, never)).toBeNull();
  });
});

describe('reminderDueAt', () => {
  it('does not depend on the clock: the same instant on two syncs a second apart', () => {
    const d = dose({ state: 'due', scheduledAt: plus(NOW, -10_000) });
    expect(reminderDueAt(d, OWNER)).toEqual(plus(NOW, -10_000));
    expect(reminderDueAt(d, OWNER)).toEqual(reminderDueAt(d, OWNER));
  });

  it('gives none for a time that is not real', () => {
    expect(reminderDueAt(dose({ scheduledAt: new Date(NaN) }), OWNER)).toBeNull();
  });
});

describe('desiredReminders near the due time (it-19 D3, F2)', () => {
  const NOW = at(18);
  const dueNow = () => dose({ state: 'due', scheduledAt: at(18) });

  it('catches up a dose that came due during the sync, a moment from now', () => {
    const [reminder] = desiredReminders([dueNow()], OWNER, new Date(NOW.getTime() + 5_000));
    expect(reminder.fireAt).toEqual(new Date(NOW.getTime() + 5_000 + REMINDER_MIN_LEAD_MS));
    expect(reminder.dueAt).toEqual(at(18));
  });

  it('keeps the same signature on two syncs a second apart, so it is not replaced', () => {
    const first = desiredReminders([dueNow()], OWNER, new Date(NOW.getTime() + 1_000))[0];
    const second = desiredReminders([dueNow()], OWNER, new Date(NOW.getTime() + 2_000))[0];
    expect(second.data.sig).toBe(first.data.sig);
    expect(second.fireAt.getTime()).toBeGreaterThan(first.fireAt.getTime());
  });

  it('leaves out a catch-up the phone already gave', () => {
    const isReminded = jest.fn(() => true);
    expect(desiredReminders([dueNow()], OWNER, new Date(NOW.getTime() + 1_000), { isReminded })).toEqual([]);
    expect(isReminded).toHaveBeenCalledWith(doseId(1), at(18));
  });

  it('changes the signature when exact alarms are allowed or taken away (it-19 D1)', () => {
    const inexact = desiredReminders([dose()], OWNER, NOW, { isExact: false })[0];
    const exact = desiredReminders([dose()], OWNER, NOW, { isExact: true })[0];
    expect(exact.data.sig).not.toBe(inexact.data.sig);
    expect(desiredReminders([dose()], OWNER, NOW)[0].data.sig).toBe(inexact.data.sig);
  });

  it('changes the signature when the due time is edited', () => {
    const before = desiredReminders([dose({ scheduledAt: at(19) })], OWNER, NOW)[0];
    const after = desiredReminders([dose({ scheduledAt: at(19, 1) })], OWNER, NOW)[0];
    expect(after.data.sig).not.toBe(before.data.sig);
  });
});
