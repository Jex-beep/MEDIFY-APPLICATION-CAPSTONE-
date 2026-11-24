import type { Recognizer } from './recognizer';

/**
 * The recognizer used where there is no speech recognition (iOS, Expo Go, a phone without a
 * speech service): Today shows no voice control. Kept in its own file so that recognizer.ts and
 * native-recognizer.ts do not import each other.
 */
export const UNSUPPORTED_RECOGNIZER: Recognizer = Object.freeze({
  isSupported: false,
  start: () => undefined,
  stop: () => undefined,
});
