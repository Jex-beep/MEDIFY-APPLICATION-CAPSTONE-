import type { DoseCardState } from '@/data/types';

import { at, dose, doseId, OTHER_OWNER, OWNER } from './reminder-test-helpers';
import {
  desiredReminders,
  MAX_SCHEDULED_REMINDERS,
  planReminders,
  readScheduled,
  REMINDER_HORIZON_MS,
  reminderFireAt,
  reminderId,
  staleDelivered,
  type PlannedReminder,
  type ScheduledReminder,
} from './reminders';

const NOW = at(18);

describe('reminderFireAt (it-10 D2)', () => {
  it('is the scheduled instant for a fixed dose, open or not', () => {
    expect(reminderFireAt(dose(), OWNER, NOW)).toEqual(at(20));
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: at(18, 30) }), OWNER, NOW)).toEqual(at(18, 30));
  });

  it('is the opening of the window for a window dose', () => {
    const evening = dose({ window: 'evening', scheduledAt: at(19) });
    expect(reminderFireAt(evening, OWNER, NOW)).toEqual(at(19));
  });

  it.each<DoseCardState>(['confirmed', 'loggedRecently', 'confirmedLate', 'skipped', 'notConfirmed'])(
    'gives none for a dose that is %s (FR-29)',
    (state) => {
      expect(reminderFireAt(dose({ state }), OWNER, NOW)).toBeNull();
    },
  );

  it('gives none for a stopped medicine, an as-needed medicine or another account', () => {
    expect(reminderFireAt(dose({ isActive: false }), OWNER, NOW)).toBeNull();
    expect(reminderFireAt(dose({ isAsNeeded: true }), OWNER, NOW)).toBeNull();
    expect(reminderFireAt(dose({ owner: OTHER_OWNER }), OWNER, NOW)).toBeNull();
  });

  it('gives none for a dose due before the catch-up time (it-19 D3)', () => {
    expect(reminderFireAt(dose({ state: 'due', scheduledAt: at(17, 55) }), OWNER, NOW)).toBeNull();
  });

  it('waits for the guard to end on a guard-blocked dose (C75)', () => {
    const blocked = dose({ state: 'guardBlocked', guardEndsAt: at(20, 10) });
    expect(reminderFireAt(blocked, OWNER, NOW)).toEqual(at(20, 10));
    const guardOverFirst = dose({ state: 'guardBlocked', guardEndsAt: at(19, 30) });
    expect(reminderFireAt(guardOverFirst, OWNER, NOW)).toEqual(at(20));
    const noGuardTime = dose({ state: 'guardBlocked' });
    expect(reminderFireAt(noGuardTime, OWNER, NOW)).toEqual(at(20));
  });

  it('gives none when the guard ends at or after the grace deadline', () => {
    const blocked = dose({ state: 'guardBlocked', guardEndsAt: at(20, 15), graceEndsAt: at(20, 15) });
    expect(reminderFireAt(blocked, OWNER, NOW)).toBeNull();
  });

  it('gives none for a date that is not a real time', () => {
    expect(reminderFireAt(dose({ scheduledAt: new Date(NaN) }), OWNER, NOW)).toBeNull();
  });
});

describe('desiredReminders (it-10 D3)', () => {
  it('builds one reminder per eligible dose, earliest first, with ids only in the data', () => {
    const list = desiredReminders(
      [dose({ n: 2, scheduledAt: at(21), name: 'Amlodipine' }), dose({ n: 1 }), dose({ n: 3, state: 'confirmed' })],
      OWNER,
      NOW,
    );
    expect(list.map((r) => r.doseId)).toEqual([doseId(1), doseId(2)]);
    expect(list[0].identifier).toBe(reminderId(doseId(1)));
    expect(list[0].fireAt).toEqual(at(20));
    expect(list[0].data).toEqual({
      kind: 'medify.dueDose',
      doseId: doseId(1),
      ownerId: OWNER,
      fireAt: at(20).getTime(),
      sig: expect.any(String),
    });
    expect(JSON.stringify(list[0].data)).not.toContain('Metformin');
  });

  it('leaves out doses at or beyond the horizon', () => {
    const edge = new Date(NOW.getTime() + REMINDER_HORIZON_MS);
    const inside = new Date(edge.getTime() - 1);
    const list = desiredReminders([dose({ n: 1, scheduledAt: edge }), dose({ n: 2, scheduledAt: inside })], OWNER, NOW);
    expect(list.map((r) => r.doseId)).toEqual([doseId(2)]);
  });

  it('keeps only the earliest reminders up to the cap', () => {
    const count = MAX_SCHEDULED_REMINDERS + 5;
    const many = Array.from({ length: count }, (_, i) =>
      dose({ n: i + 1, scheduledAt: new Date(NOW.getTime() + (count - i) * 60_000) }),
    );
    const list = desiredReminders(many, OWNER, NOW);
    expect(list).toHaveLength(MAX_SCHEDULED_REMINDERS);
    expect(list[0].doseId).toBe(doseId(count));
    expect(list.some((r) => r.doseId === doseId(1))).toBe(false);
  });

  it('never lists the same dose twice', () => {
    expect(desiredReminders([dose(), dose()], OWNER, NOW)).toHaveLength(1);
  });

  it('carries the due instant next to the fire instant', () => {
    const [reminder] = desiredReminders([dose()], OWNER, NOW);
    expect(reminder.dueAt).toEqual(at(20));
  });
});

function scheduledFrom(planned: PlannedReminder): ScheduledReminder {
  const read = readScheduled({ identifier: planned.identifier, data: planned.data });
  if (!read) throw new Error('not a Medify reminder');
  return read;
}

describe('readScheduled', () => {
  it('reads a Medify reminder and ignores anything else', () => {
    const [planned] = desiredReminders([dose()], OWNER, NOW);
    expect(scheduledFrom(planned)).toEqual({
      identifier: planned.identifier,
      doseId: doseId(1),
      ownerId: OWNER,
      sig: planned.data.sig,
    });
    expect(readScheduled({ identifier: 'something-else', data: {} })).toBeNull();
  });

  it('keeps a Medify identifier with unreadable data, so it can be removed', () => {
    expect(readScheduled({ identifier: reminderId('x'), data: null })).toEqual({
      identifier: reminderId('x'),
      doseId: null,
      ownerId: null,
      sig: null,
    });
  });
});

describe('planReminders (it-10 D3)', () => {
  const desired = desiredReminders([dose({ n: 1 }), dose({ n: 2, scheduledAt: at(21) })], OWNER, NOW);

  it('schedules what is missing and leaves unchanged reminders alone', () => {
    const plan = planReminders(desired, [scheduledFrom(desired[0])]);
    expect(plan.cancel).toEqual([]);
    expect(plan.schedule).toEqual([desired[1]]);
  });

  it('cancels reminders that are no longer wanted', () => {
    const gone = desiredReminders([dose({ n: 9 })], OWNER, NOW)[0];
    const plan = planReminders(desired, [scheduledFrom(desired[0]), scheduledFrom(desired[1]), scheduledFrom(gone)]);
    expect(plan).toEqual({ cancel: [gone.identifier], schedule: [] });
  });

  it('replaces a reminder whose time or text changed', () => {
    const moved = desiredReminders([dose({ n: 1, scheduledAt: at(20, 30) })], OWNER, NOW);
    const renamed = desiredReminders([dose({ n: 1, name: 'Metformin XR' })], OWNER, NOW);
    expect(planReminders(moved, [scheduledFrom(desired[0])])).toEqual({
      cancel: [desired[0].identifier],
      schedule: moved,
    });
    expect(planReminders(renamed, [scheduledFrom(desired[0])]).schedule).toEqual(renamed);
  });

  it('replaces a reminder that belongs to another account or cannot be read', () => {
    const others = desiredReminders([dose({ n: 1, owner: OTHER_OWNER })], OTHER_OWNER, NOW)[0];
    expect(planReminders(desired.slice(0, 1), [scheduledFrom(others)])).toEqual({
      cancel: [others.identifier],
      schedule: [desired[0]],
    });
    const broken = readScheduled({ identifier: reminderId('broken'), data: 7 });
    expect(planReminders([], broken ? [broken] : [])).toEqual({ cancel: [reminderId('broken')], schedule: [] });
  });
});

describe('staleDelivered (it-10 D5)', () => {
  const delivered = (n: number, owner = OWNER): ScheduledReminder => ({
    identifier: reminderId(doseId(n)),
    doseId: doseId(n),
    ownerId: owner,
    sig: 's',
  });

  it('keeps the notification of a dose that can still be confirmed', () => {
    const doses = [
      dose({ n: 1, state: 'due', scheduledAt: at(17, 55) }),
      dose({ n: 2, state: 'notConfirmed', scheduledAt: at(14), lateDeadline: at(20) }),
      dose({ n: 3, state: 'guardBlocked', scheduledAt: at(17, 50) }),
    ];
    expect(staleDelivered([delivered(1), delivered(2), delivered(3)], doses, OWNER, NOW)).toEqual([]);
  });

  it.each<DoseCardState>(['confirmed', 'loggedRecently', 'confirmedLate', 'skipped'])(
    'removes the notification of a dose that is %s',
    (state) => {
      expect(staleDelivered([delivered(1)], [dose({ n: 1, state })], OWNER, NOW)).toEqual([reminderId(doseId(1))]);
    },
  );

  it('removes it when late confirmation has closed, the medicine stopped or the dose is gone', () => {
    const doses = [
      dose({ n: 1, state: 'notConfirmed', scheduledAt: at(8), lateDeadline: at(14) }),
      dose({ n: 2, state: 'notConfirmed', scheduledAt: at(8) }),
      dose({ n: 3, state: 'due', scheduledAt: at(17, 55), isActive: false }),
    ];
    expect(staleDelivered([delivered(1), delivered(2), delivered(3), delivered(4)], doses, OWNER, NOW)).toEqual(
      [1, 2, 3, 4].map((n) => reminderId(doseId(n))),
    );
  });

  it('removes another account’s notification and one that cannot be read', () => {
    const unreadable: ScheduledReminder = { identifier: reminderId('x'), doseId: null, ownerId: null, sig: null };
    expect(
      staleDelivered([delivered(1, OTHER_OWNER), unreadable], [dose({ n: 1, state: 'due' })], OWNER, NOW),
    ).toEqual([reminderId(doseId(1)), reminderId('x')]);
  });
});
