import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { createNativeRecognizer, type SpeechModuleLike } from './native-recognizer';
import { UNSUPPORTED_RECOGNIZER } from './unsupported-recognizer';

/**
 * Speech recognition behind a small port (it-12 D12, it-18 D2, D5). The web build uses
 * recognizer.web.ts. On Android, a build that includes the speech package's native module uses
 * native-recognizer.ts; Expo Go has no such module, so it reports "unsupported" and Today shows
 * no voice control. iOS is not offered voice (the paper limits it to Android and the web).
 * Medify only ever receives text; it never records sound.
 */

/**
 * Why listening ended without a result. `blocked`: the microphone is not allowed. `noSpeech`:
 * nothing (or nothing usable) was heard. `unavailable`: the speech service cannot be used right
 * now (no service, no connection, language not supported). `failed`: anything else.
 */
export type RecognizerErrorKind = 'noSpeech' | 'blocked' | 'unavailable' | 'failed';

export interface RecognizerListeners {
  /** The language tag, e.g. 'en-PH'. */
  lang: string;
  /**
   * The microphone is open and listening has begun (after any permission prompt). The listening
   * time limit counts from here, not from the press.
   */
  onStart(): void;
  /** The readings of what was heard, most likely first. */
  onResult(alternatives: string[]): void;
  onError(kind: RecognizerErrorKind): void;
  /** Listening ended, for any reason (after a result, an error or stop()). */
  onEnd(): void;
}

export interface Recognizer {
  isSupported: boolean;
  start(listeners: RecognizerListeners): void;
  stop(): void;
}

export { UNSUPPORTED_RECOGNIZER };

/**
 * The speech package's native module name. Loaded directly (not through the package's index,
 * which throws when its native code is missing) so Expo Go keeps working. The package version is
 * pinned exactly in package.json so this name cannot change underneath.
 */
const SPEECH_MODULE_NAME = 'ExpoSpeechRecognition';

function loadSpeechModule(): SpeechModuleLike | null {
  try {
    return requireOptionalNativeModule<SpeechModuleLike>(SPEECH_MODULE_NAME);
  } catch {
    return null;
  }
}

export function createRecognizer(): Recognizer {
  if (Platform.OS !== 'android') return UNSUPPORTED_RECOGNIZER;
  return createNativeRecognizer(loadSpeechModule());
}
