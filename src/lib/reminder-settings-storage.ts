import * as SecureStore from 'expo-secure-store';

/** Keys may use letters, digits, ".", "-" and "_" (expo-secure-store, SDK 58). */
const KEY = 'medify.reminders.enabled';

export interface ReminderSettingsStorage {
  /** True = on, false = off, null = never chosen on this phone. */
  read(): Promise<boolean | null>;
  write(isEnabled: boolean): Promise<void>;
}

/**
 * The reminders on/off choice, per phone (it-10 D6): the permission, the channel and the alarms
 * all belong to the device. Not a secret, just small and local, like the onboarding flag.
 */
export const reminderSettingsStorage: ReminderSettingsStorage = {
  read: async () => {
    const value = await SecureStore.getItemAsync(KEY);
    return value === '1' ? true : value === '0' ? false : null;
  },
  write: (isEnabled) => SecureStore.setItemAsync(KEY, isEnabled ? '1' : '0'),
};
