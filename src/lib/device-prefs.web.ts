import type { DevicePrefKey, DevicePrefPort } from './device-prefs';

export type { DevicePrefKey, DevicePrefPort } from './device-prefs';

/** Web: localStorage. Private mode or a blocked store gives null, never an error (it-19 D9). */
export async function readPref(key: DevicePrefKey): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** A blocked store keeps the choice for this visit only; the screen still uses the new value. */
export async function writePref(key: DevicePrefKey, value: string): Promise<void> {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Nothing to do: the in-memory choice still applies until the page reloads.
  }
}

export const devicePrefs: DevicePrefPort = { read: readPref, write: writePref };
