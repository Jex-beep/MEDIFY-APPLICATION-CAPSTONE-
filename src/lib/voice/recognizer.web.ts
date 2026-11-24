import type { Recognizer, RecognizerErrorKind, RecognizerListeners } from './recognizer';

export type { Recognizer, RecognizerErrorKind, RecognizerListeners } from './recognizer';

/**
 * The browser's own speech recognition (it-12 D12): window.SpeechRecognition, or the prefixed
 * webkitSpeechRecognition in Chrome and Edge. Not in Firefox, and only in a secure context
 * (https or localhost). Thin by design, checked in a browser (excluded from unit coverage).
 *
 * The browser may send the sound to its own speech service; Medify gets only the text.
 * Listening is for one phrase: no interim results, not continuous, up to five readings.
 */

/** Only the parts of the Web Speech API that Medify uses. */
interface SpeechAlternativeLike {
  readonly transcript: string;
}

interface SpeechResultLike {
  readonly length: number;
  readonly [index: number]: SpeechAlternativeLike;
}

interface SpeechResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechResultLike;
}

interface SpeechResultEventLike {
  readonly results: SpeechResultListLike;
}

interface SpeechErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface SpeechWindow {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

const MAX_ALTERNATIVES = 5;

function findConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const speechWindow = window as unknown as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function errorKind(code: string): RecognizerErrorKind {
  if (code === 'no-speech') return 'noSpeech';
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'blocked';
  if (code === 'network' || code === 'language-not-supported') return 'unavailable';
  return 'failed';
}

function readAlternatives(event: SpeechResultEventLike): string[] {
  const first = event.results.length > 0 ? event.results[0] : null;
  if (!first) return [];
  const alternatives: string[] = [];
  for (let i = 0; i < first.length && i < MAX_ALTERNATIVES; i += 1) {
    const transcript = first[i]?.transcript;
    if (typeof transcript === 'string' && transcript.trim() !== '') alternatives.push(transcript);
  }
  return alternatives;
}

export function createRecognizer(): Recognizer {
  const Constructor = findConstructor();
  /** The session in progress; a stopped session reports nothing more but its end. */
  let session: { recognition: SpeechRecognitionLike; isStopped: boolean } | null = null;

  const stop = () => {
    if (!session) return;
    session.isStopped = true;
    session.recognition.abort();
  };

  const start = (listeners: RecognizerListeners) => {
    if (!Constructor) return;
    stop();
    const recognition = new Constructor();
    const current = { recognition, isStopped: false };
    session = current;
    recognition.lang = listeners.lang;
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = MAX_ALTERNATIVES;
    recognition.onstart = () => {
      if (!current.isStopped) listeners.onStart();
    };
    recognition.onresult = (event) => {
      if (current.isStopped) return;
      const alternatives = readAlternatives(event);
      if (alternatives.length > 0) listeners.onResult(alternatives);
      else listeners.onError('noSpeech');
    };
    recognition.onerror = (event) => {
      // "aborted" after our own stop() is not an error.
      if (current.isStopped) return;
      listeners.onError(errorKind(event.error));
    };
    recognition.onend = () => {
      if (session === current) session = null;
      listeners.onEnd();
    };
    try {
      recognition.start();
    } catch {
      if (session === current) session = null;
      listeners.onError('failed');
      listeners.onEnd();
    }
  };

  return { isSupported: Constructor !== null, start, stop };
}
