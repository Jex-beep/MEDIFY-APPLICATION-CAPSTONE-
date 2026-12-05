// Test-only fakes for the reminder controller (excluded from coverage).
import type { DoseView } from '@/data/types';
import { at, dose } from '@/domain/reminder-test-helpers';
import type {
  DeviceNotification,
  DevicePermission,
  ExactAlarmAccess,
  NotificationTap,
  Notifier,
  ReminderRequest,
} from '@/lib/notifications/notifier';

import { createReminderController } from './reminder-controller';

export const NOW = at(18);

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ALLOWED: ExactAlarmAccess = { isAllowed: true, canAsk: true };

export function fakeNotifier(permission: DevicePermission = { isGranted: true, canAskAgain: true }) {
  const scheduled = new Map<string, ReminderRequest>();
  const delivered = new Map<string, DeviceNotification>();
  const state = { permission, afterRequest: permission, exact: ALLOWED, exactAfterOpen: ALLOWED };
  const notifier: jest.Mocked<Notifier> = {
    isSupported: true,
    getPermission: jest.fn(async () => state.permission),
    requestPermission: jest.fn(async () => {
      state.permission = state.afterRequest;
      return state.permission;
    }),
    getExactAlarms: jest.fn(async () => state.exact),
    openExactAlarmSettings: jest.fn(async () => {
      state.exact = state.exactAfterOpen;
      return state.exact;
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
  /** The phone shows a scheduled reminder: it leaves the schedule and enters the tray. */
  const fire = (identifier: string) => {
    const request = scheduled.get(identifier);
    if (!request) throw new Error(`not scheduled: ${identifier}`);
    scheduled.delete(identifier);
    delivered.set(identifier, { identifier, data: request.data });
  };
  return { notifier, scheduled, delivered, state, fire };
}

export interface SetupOptions {
  doses?: DoseView[];
  setting?: boolean | null;
  permission?: DevicePermission;
  now?: Date;
}

export function setup(options: SetupOptions = {}) {
  const device = fakeNotifier(options.permission);
  const source = { doses: options.doses ?? [dose({ n: 1 }), dose({ n: 2, scheduledAt: at(21) })] };
  const stored = { value: options.setting === undefined ? true : options.setting };
  const clock = { now: options.now ?? NOW };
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
    now: () => clock.now,
  });
  const ids = () => [...device.scheduled.keys()].sort();
  return { ...device, controller, source, stored, clock, listBetween, settings, ids };
}
