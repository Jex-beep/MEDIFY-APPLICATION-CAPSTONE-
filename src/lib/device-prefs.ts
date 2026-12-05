import * as SecureStore from 'expo-secure-store';

/**
 * Small choices kept on this device (it-19 D9). They work offline and send nothing to the
 * server. Text size is per device (it applies before sign-in); the voice help is per account on
 * the device, so each account sees the privacy text before its own first listen.
 * Keys may use letters, digits, ".", "-" and "_" (expo-secure-store, SDK 58).
 */
export type DevicePrefKey =
  | 'medify.display.textSize'
  | `medify.voice.helpHidden.${string}`
  | 'medify.reminders.exactCardHidden';

/** The port consumers inject, so tests use a fake. */
export interface DevicePrefPort {
  read(key: DevicePrefKey): Promise<string | null>;
  write(key: DevicePrefKey, value: string): Promise<void>;
}

/** The stored text, or null when nothing is stored or the store can't be read. */
export async function readPref(key: DevicePrefKey): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

/** Rejects if the store fails; callers decide whether that matters. */
export function writePref(key: DevicePrefKey, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value);
}

export const devicePrefs: DevicePrefPort = { read: readPref, write: writePref };
