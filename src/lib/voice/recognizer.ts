/**
 * Speech recognition behind a small port (it-12 D12). Android and iOS have none in Expo Go, so
 * this default reports "unsupported" and Today shows no voice control. The web build uses
 * recognizer.web.ts. Medify only ever receives text; it never records sound.
 */

export type RecognizerErrorKind = 'noSpeech' | 'blocked' | 'failed';

export interface RecognizerListeners {
  /** The browser's language tag, e.g. 'en-PH'. */
  lang: string;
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

export function createRecognizer(): Recognizer {
  return {
    isSupported: false,
    start: () => undefined,
    stop: () => undefined,
  };
}
