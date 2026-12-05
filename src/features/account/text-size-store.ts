import { devicePrefs, type DevicePrefPort } from '@/lib/device-prefs';
import type { TextSizeStore } from '@/theme';

const KEY = 'medify.display.textSize';

/** The text size, kept per device (it-19 D8, D9): it works before sign-in and offline. */
export function textSizeStore(port: DevicePrefPort = devicePrefs): TextSizeStore {
  return {
    read: () => port.read(KEY),
    write: (size) => port.write(KEY, size),
  };
}

/** The one the app uses; a constant, so the provider reads it once. */
export const DEVICE_TEXT_SIZE_STORE = textSizeStore();
