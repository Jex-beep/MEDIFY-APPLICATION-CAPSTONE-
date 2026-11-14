import type { DoseView } from '@/data/types';
import { at, dose, doseId, OTHER_OWNER, OWNER } from '@/domain/reminder-test-helpers';
import { reminderId } from '@/domain/reminders';
import { UNSUPPORTED_NOTIFIER, type DeviceNotification, type NotificationTap, type Notifier, type ReminderRequest } from '@/lib/notifications/notifier';

import { createReminderController } from './reminder-controller';

const NOW = at(18);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeNotifier(permission = { isGranted: true, canAskAgain: true }) {
  const scheduled = new Map<string, ReminderRequest>();
  const delivered = new Map<string, DeviceNotification>();
  const state = { permission, afterRequest: permission };
  const notifier: jest.Mocked<Notifier> = {
    isSupported: true,
    getPermission: jest.fn(async () => state.permission),
    requestPermission: jest.fn(async () => {
      state.permission = state.afterRequest;
      return state.permission;
    }),
    listScheduled: jest.fn(async () => [...scheduled.values()].map((r) => ({ identifier: r.identifier, data: r.data }))),
    schedule: jest.fn(async (request: ReminderRequest) => {
      scheduled.set(request.identifier, request);
    }),
    cancel: jest.fn(async (identifier: string) => {
      scheduled.delete(identifier);
    }),
    listDelivered: jest.fn(async () => [...delivered.values()]),
    dismiss: jest.fn(async (identifier: string) => {
      delivered.delete(identifier);
    }),
    clearAll: jest.fn(async () => {
      scheduled.clear();
      delivered.clear();
    }),
    onTap: jest.fn((_listener: (tap: NotificationTap) => void) => () => {}),
  };
  return { notifier, scheduled, delivered, state };
}

function setup(options: { doses?: DoseView[]; setting?: boolean | null; permission?: { isGranted: boolean; canAskAgain: boolean } } = {}) {
  const device = fakeNotifier(options.permission);
  const source = { doses: options.doses ?? [dose({ n: 1 }), dose({ n: 2, scheduledAt: at(21) })] };
  const stored = { value: options.setting === undefined ? true : options.setting };
  const listBetween = jest.fn(async (_from: Date, _to: Date) => source.doses);
  const settings = {
    read: jest.fn(async () => stored.value),
    write: jest.fn(async (isEnabled: boolean) => {
      stored.value = isEnabled;
    }),
  };
  const controller = createReminderController({
    notifier: device.notifier,
    doses: { listBetween },
    settings,
    now: () => NOW,
  });
  const ids = () => [...device.scheduled.keys()].sort();
  return { ...device, controller, source, stored, listBetween, settings, ids };
}

const ID1 = reminderId(doseId(1));
const ID2 = reminderId(doseId(2));

describe('reminder controller: scheduling (it-10 D5)', () => {
  it('schedules the account’s upcoming doses once bound, reading one day back and two ahead', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    expect(t.ids()).toEqual([ID1, ID2]);
    expect(t.scheduled.get(ID1)).toMatchObject({ fireAt: at(20), title: expect.stringContaining('Metformin') });
    expect(t.listBetween).toHaveBeenCalledWith(at(18, 0, -1), at(18, 0, 2));
    expect(t.controller.getState()).toEqual({ status: 'on', isBusy: false, lastSyncFailed: false, isWanted: true });
  });

  it('does nothing before an account is bound', async () => {
    const t = setup();
    await t.controller.sync();
    expect(t.listBetween).not.toHaveBeenCalled();
    expect(t.notifier.clearAll).not.toHaveBeenCalled();
    expect(t.controller.getState().status).toBe('on');
  });

  it('leaves unchanged reminders alone on the next sync', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(2);
    expect(t.notifier.cancel).not.toHaveBeenCalled();
  });

  it('cancels the reminder and clears the tray when a dose is confirmed on another device (FR-29)', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.delivered.set(ID1, { identifier: ID1, data: t.scheduled.get(ID1)?.data });
    t.source.doses = [dose({ n: 1, state: 'loggedRecently' }), dose({ n: 2, scheduledAt: at(21) })];
    await t.controller.sync();
    expect(t.ids()).toEqual([ID2]);
    expect(t.delivered.size).toBe(0);
  });

  it('keeps the reminders when the doses cannot be read', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.listBetween.mockRejectedValueOnce(new Error('offline'));
    await t.controller.sync();
    expect(t.ids()).toEqual([ID1, ID2]);
    expect(t.controller.getState().lastSyncFailed).toBe(true);
    await t.controller.sync();
    expect(t.controller.getState().lastSyncFailed).toBe(false);
  });

  it('keeps going when one reminder cannot be scheduled, and reports it', async () => {
    const t = setup();
    t.notifier.schedule.mockRejectedValueOnce(new Error('alarm limit'));
    await t.controller.bind(OWNER);
    expect(t.ids()).toEqual([ID2]);
    expect(t.controller.getState().lastSyncFailed).toBe(true);
  });

  it('changes nothing when the permission cannot be read', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.notifier.getPermission.mockRejectedValueOnce(new Error('bridge'));
    await t.controller.sync();
    expect(t.ids()).toEqual([ID1, ID2]);
    expect(t.controller.getState()).toMatchObject({ status: 'on', lastSyncFailed: true });
  });

  it('runs once more, not once per signal, when signals arrive during a sync', async () => {
    const t = setup();
    const gate = deferred<DoseView[]>();
    t.listBetween.mockReturnValueOnce(gate.promise);
    const first = t.controller.bind(OWNER);
    void t.controller.sync();
    void t.controller.sync();
    const last = t.controller.sync();
    gate.resolve(t.source.doses);
    await Promise.all([first, last]);
    expect(t.listBetween).toHaveBeenCalledTimes(2);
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

describe('reminder controller: clearing (sign-out, account switch)', () => {
  it('removes everything, and later signals schedule nothing', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.delivered.set(ID1, { identifier: ID1, data: {} });
    await t.controller.clear();
    await t.controller.sync();
    expect(t.ids()).toEqual([]);
    expect(t.delivered.size).toBe(0);
  });

  it('leaves nothing scheduled when it happens during a sync', async () => {
    const t = setup();
    const gate = deferred<DoseView[]>();
    t.listBetween.mockReturnValueOnce(gate.promise);
    const binding = t.controller.bind(OWNER);
    const clearing = t.controller.clear();
    gate.resolve(t.source.doses);
    await Promise.all([binding, clearing]);
    expect(t.ids()).toEqual([]);
    expect(t.notifier.schedule).not.toHaveBeenCalled();
  });

  it('stops scheduling part-way when it happens between two reminders', async () => {
    const t = setup();
    const gate = deferred<void>();
    const started = deferred<void>();
    t.notifier.schedule.mockImplementationOnce(async (request) => {
      started.resolve();
      await gate.promise;
      t.scheduled.set(request.identifier, request);
    });
    const binding = t.controller.bind(OWNER);
    await started.promise;
    const clearing = t.controller.clear();
    gate.resolve();
    await Promise.all([binding, clearing]);
    expect(t.ids()).toEqual([]);
    expect(t.notifier.schedule).toHaveBeenCalledTimes(1);
  });

  it('clears the first account before scheduling for the next one', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.source.doses = [dose({ n: 7, owner: OTHER_OWNER })];
    await t.controller.bind(OTHER_OWNER);
    expect(t.notifier.clearAll).toHaveBeenCalledTimes(1);
    expect(t.ids()).toEqual([reminderId(doseId(7))]);
    expect(t.scheduled.get(reminderId(doseId(7)))?.data.ownerId).toBe(OTHER_OWNER);
  });

  it('a bind that follows a clear waits for it, so the new account keeps its reminders', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    const clearing = t.controller.clear();
    const binding = t.controller.bind(OWNER);
    await Promise.all([clearing, binding]);
    expect(t.ids()).toEqual([ID1, ID2]);
  });

  it('never schedules a dose that belongs to another account', async () => {
    const t = setup({ doses: [dose({ n: 1, owner: OTHER_OWNER })] });
    await t.controller.bind(OWNER);
    expect(t.ids()).toEqual([]);
  });
});

describe('reminder controller: setting and permission (it-10 D6)', () => {
  it('asks first: nothing is scheduled until the person turns reminders on', async () => {
    const t = setup({ setting: null });
    await t.controller.bind(OWNER);
    expect(t.controller.getState()).toMatchObject({ status: 'ask', isWanted: false });
    expect(t.ids()).toEqual([]);
    expect(await t.controller.turnOn()).toBe('on');
    expect(t.controller.getState().isWanted).toBe(true);
    expect(t.settings.write).toHaveBeenCalledWith(true);
    expect(t.ids()).toEqual([ID1, ID2]);
  });

  it('is blocked when the system refuses and will not ask again; the choice is still stored', async () => {
    const t = setup({ setting: null, permission: { isGranted: false, canAskAgain: true } });
    t.state.afterRequest = { isGranted: false, canAskAgain: false };
    await t.controller.bind(OWNER);
    expect(t.controller.getState().status).toBe('ask');
    expect(await t.controller.turnOn()).toBe('blocked');
    expect(t.stored.value).toBe(true);
    expect(t.ids()).toEqual([]);
    // Allowed later in the phone's settings: the next sync turns reminders on.
    t.state.permission = { isGranted: true, canAskAgain: true };
    await t.controller.sync();
    expect(t.controller.getState().status).toBe('on');
    expect(t.ids()).toEqual([ID1, ID2]);
  });

  it('removes reminders when the permission is taken away, and says the person wanted them', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.state.permission = { isGranted: false, canAskAgain: false };
    await t.controller.sync();
    expect(t.controller.getState()).toMatchObject({ status: 'blocked', isWanted: true });
    expect(t.ids()).toEqual([]);
  });

  it('turning off removes everything and stays off', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    await t.controller.turnOff();
    expect(t.stored.value).toBe(false);
    expect(t.controller.getState()).toMatchObject({ status: 'off', isWanted: false });
    await t.controller.sync();
    expect(t.ids()).toEqual([]);
    expect(t.notifier.getPermission).toHaveBeenCalledTimes(1);
  });

  it('shows busy while turning on, and tells its listeners', async () => {
    const t = setup({ setting: null });
    const seen: boolean[] = [];
    const stop = t.controller.subscribe(() => seen.push(t.controller.getState().isBusy));
    await t.controller.turnOn();
    stop();
    expect(seen[0]).toBe(true);
    expect(t.controller.getState().isBusy).toBe(false);
  });

  it('treats an unreadable setting as never chosen, and survives a failed write', async () => {
    const t = setup();
    t.settings.read.mockRejectedValueOnce(new Error('keystore'));
    await t.controller.bind(OWNER);
    expect(t.controller.getState().status).toBe('ask');
    t.settings.write.mockRejectedValueOnce(new Error('keystore'));
    t.notifier.requestPermission.mockRejectedValueOnce(new Error('bridge'));
    expect(await t.controller.turnOn()).toBe('on');
  });
});

describe('reminder controller: unsupported (web, mock mode)', () => {
  it('does nothing at all', async () => {
    const listBetween = jest.fn();
    const controller = createReminderController({
      notifier: UNSUPPORTED_NOTIFIER,
      doses: { listBetween },
      settings: { read: jest.fn(), write: jest.fn() },
      now: () => NOW,
    });
    await controller.bind(OWNER);
    await controller.sync();
    await controller.doseHandled(doseId(1));
    await controller.turnOff();
    await controller.clear();
    expect(await controller.turnOn()).toBe('unsupported');
    expect(controller.getState()).toEqual({ status: 'unsupported', isBusy: false, lastSyncFailed: false, isWanted: false });
    expect(listBetween).not.toHaveBeenCalled();
  });
});
