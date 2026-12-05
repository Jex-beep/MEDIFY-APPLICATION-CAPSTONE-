import type { DoseView } from '@/data/types';
import { at, dose, doseId, OWNER } from '@/domain/reminder-test-helpers';
import { REMINDER_MIN_LEAD_MS, reminderId } from '@/domain/reminders';

import { deferred, setup } from './reminder-controller-test-helpers';

const ID1 = reminderId(doseId(1));
const ID2 = reminderId(doseId(2));
const seconds = (date: Date, s: number) => new Date(date.getTime() + s * 1_000);

describe('reminder controller: an edit made just before the dose (it-19 D3, F2)', () => {
  it('a dose signal during a run reschedules the edited time (3:57:11, edited to 3:58)', async () => {
    const t = setup({ now: seconds(at(15, 57), 11), doses: [dose({ n: 1, state: 'due', scheduledAt: at(16, 30) })] });
    await t.controller.bind(OWNER);
    expect(t.scheduled.get(ID1)?.fireAt).toEqual(at(16, 30));

    // A sync is running (slow read) when the save's signal arrives.
    const gate = deferred<DoseView[]>();
    t.listBetween.mockReturnValueOnce(gate.promise);
    const running = t.controller.sync();
    t.source.doses = [dose({ n: 1, state: 'due', scheduledAt: at(15, 58) })];
    const signal = t.controller.sync();
    gate.resolve([dose({ n: 1, state: 'due', scheduledAt: at(16, 30) })]);
    await Promise.all([running, signal]);

    expect(t.scheduled.get(ID1)?.fireAt).toEqual(at(15, 58));
  });

  it('still reminds when the edited time passes while the sync is running', async () => {
    const t = setup({ now: seconds(at(15, 57), 11), doses: [dose({ n: 1, state: 'due', scheduledAt: at(16, 30) })] });
    await t.controller.bind(OWNER);
    t.source.doses = [dose({ n: 1, state: 'due', scheduledAt: at(15, 58) })];
    t.clock.now = seconds(at(15, 58), 1);
    await t.controller.sync();
    expect(t.scheduled.get(ID1)?.fireAt).toEqual(seconds(at(15, 58), 1 + REMINDER_MIN_LEAD_MS / 1_000));
  });

  it('schedules a catch-up reminder once across three syncs, even after it fired and was swiped away', async () => {
    const due = at(15, 58);
    const t = setup({ now: seconds(due, 5), doses: [dose({ n: 1, state: 'due', scheduledAt: due })] });
    await t.controller.bind(OWNER);
    t.clock.now = seconds(due, 6);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(1);

    t.fire(ID1);
    t.delivered.clear(); // swiped away
    t.clock.now = seconds(due, 20);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(1);
    expect(t.ids()).toEqual([]);
  });

  it('gives no catch-up while that dose’s reminder is still in the tray', async () => {
    const due = at(15, 58);
    const t = setup({ now: seconds(due, -30), doses: [dose({ n: 1, state: 'due', scheduledAt: due })] });
    await t.controller.bind(OWNER);
    t.fire(ID1);
    t.clock.now = seconds(due, 10);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(1);
    expect(t.ids()).toEqual([]);
    expect(t.delivered.has(ID1)).toBe(true);
  });

  it('a reminder that fired on time is not repeated by a sync within the catch-up time', async () => {
    const due = at(15, 58);
    const t = setup({ now: seconds(due, -30), doses: [dose({ n: 1, state: 'due', scheduledAt: due })] });
    await t.controller.bind(OWNER);
    t.fire(ID1);
    t.delivered.clear();
    t.clock.now = seconds(due, 30);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(1);
  });

  it('reminds again when the dose is moved to a new time that has just passed', async () => {
    const t = setup({ now: seconds(at(15, 50), 0), doses: [dose({ n: 1, state: 'due', scheduledAt: at(15, 55) })] });
    await t.controller.bind(OWNER);
    t.fire(ID1);
    t.delivered.clear();
    t.source.doses = [dose({ n: 1, state: 'due', scheduledAt: at(15, 58) })];
    t.clock.now = seconds(at(15, 58), 3);
    await t.controller.sync();
    expect(t.ids()).toEqual([ID1]);
  });

  it('clear() forgets what it reminded', async () => {
    const due = at(15, 58);
    const t = setup({ now: seconds(due, 5), doses: [dose({ n: 1, state: 'due', scheduledAt: due })] });
    await t.controller.bind(OWNER);
    t.fire(ID1);
    await t.controller.clear();
    t.clock.now = seconds(due, 10);
    await t.controller.bind(OWNER);
    expect(t.notifier.schedule).toHaveBeenCalledTimes(2);
  });

  it('still schedules the catch-up when the tray cannot be read', async () => {
    const due = at(15, 58);
    const t = setup({ now: seconds(due, 5), doses: [dose({ n: 1, state: 'due', scheduledAt: due })] });
    t.notifier.listDelivered.mockRejectedValue(new Error('bridge'));
    await t.controller.bind(OWNER);
    expect(t.ids()).toEqual([ID1]);
  });
});

describe('reminder controller: a dose that was just confirmed or skipped (FR-29)', () => {
  it('cancels and dismisses that reminder at once', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.delivered.set(ID1, { identifier: ID1, data: {} });
    await t.controller.doseHandled(doseId(1));
    expect(t.ids()).toEqual([ID2]);
    expect(t.delivered.has(ID1)).toBe(false);
  });

  it('is never re-added by a sync that read the doses before the confirmation', async () => {
    const t = setup();
    const gate = deferred<DoseView[]>();
    t.listBetween.mockReturnValueOnce(gate.promise);
    const binding = t.controller.bind(OWNER);
    await t.controller.doseHandled(doseId(1));
    // The read still says "not yet open"; the follow-up read fails, so nothing corrects it later.
    t.listBetween.mockRejectedValue(new Error('offline'));
    gate.resolve([dose({ n: 1 }), dose({ n: 2, scheduledAt: at(21) })]);
    await binding;
    await t.controller.sync();
    expect(t.ids()).toEqual([ID2]);
  });

  it('survives a failing cancel', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.notifier.cancel.mockRejectedValueOnce(new Error('bridge'));
    await expect(t.controller.doseHandled(doseId(1))).resolves.toBeUndefined();
  });
});
