import type { ReminderSettingsStorage } from './reminder-settings-storage';

/** The web has no dose reminders (it-10 D8), so there is nothing to remember. */
export const reminderSettingsStorage: ReminderSettingsStorage = {
  read: async () => null,
  write: async () => {},
};
