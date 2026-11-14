import { dataSource, repositories } from '@/data';
import { UNSUPPORTED_NOTIFIER, type Notifier } from '@/lib/notifications/notifier';
import type { ReminderSettingsStorage } from '@/lib/reminder-settings-storage';

import { clearDoseIntent } from './dose-intent';
import { createReminderController, type ReminderController } from './reminder-controller';

const NO_SETTINGS: ReminderSettingsStorage = { read: async () => null, write: async () => {} };

/**
 * The phone's notification system, only with a real backend (it-10 D8). Mock mode runs on a
 * scenario clock, so a real alarm would contradict the screen; unit tests therefore never load
 * expo-notifications either. Loaded lazily, as the Supabase backend is. On the web the adapter
 * resolves to a no-op.
 */
function devicePorts(): { notifier: Notifier; settings: ReminderSettingsStorage } {
  if (dataSource !== 'supabase') return { notifier: UNSUPPORTED_NOTIFIER, settings: NO_SETTINGS };
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { createDeviceNotifier } =
    require('@/lib/notifications/device-notifier') as typeof import('@/lib/notifications/device-notifier');
  const { reminderSettingsStorage } =
    require('@/lib/reminder-settings-storage') as typeof import('@/lib/reminder-settings-storage');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return { notifier: createDeviceNotifier(), settings: reminderSettingsStorage };
}

const ports = devicePorts();

const controller = createReminderController({
  notifier: ports.notifier,
  doses: repositories.doses,
  settings: ports.settings,
  now: () => repositories.clock.now(),
});

/** The app's dose reminders (it-10). */
export const reminders: ReminderController = {
  ...controller,
  // Sign-out and account switch also forget a tapped dose that was waiting to be opened.
  clear: () => {
    clearDoseIntent();
    return controller.clear();
  },
};

/** Notification taps, including the one that started the app. Returns the cleanup. */
export const onReminderTap: Notifier['onTap'] = (listener) => ports.notifier.onTap(listener);
