import type { Recognizer, RecognizerErrorKind, RecognizerListeners } from './recognizer';
import { UNSUPPORTED_RECOGNIZER } from './unsupported-recognizer';

/**
 * Speech recognition on the Android phone (it-18 D2; FR-45, FR-46). A thin adapter over the
 * phone's own recognition service, reached through the native module of the speech package
 * approved in it-18 sign-off 1. It is given the module (or null in Expo Go) so it can be tested
 * against a fake; recognizer.ts hands it the real one.
 *
 * One phrase per session: no interim results, not continuous, up to five readings. No sound is
 * kept (recordingOptions.persist is false). The microphone permission is asked for only when
 * listening is started, i.e. on the second press of "Say a medicine", after the privacy line.
 * Recognition stays on the phone when an English on-device model is installed (D4); otherwise
 * the phone's speech service is used, which may send the sound to its maker.
 */

/** Events of the native module that Medify uses, with only the fields it reads. */
export interface SpeechEventMap {
  start: null;
  end: null;
  nomatch: null;
  result: { isFinal: boolean; results: readonly { transcript: string }[] };
  error: { error: string };
}

export interface SpeechStartOptions {
  lang: string;
  interimResults: false;
  continuous: false;
  maxAlternatives: number;
  requiresOnDeviceRecognition: boolean;
  addsPunctuation: false;
  recordingOptions: { persist: false };
}

/** The parts of the native module that Medify uses. */
export interface SpeechModuleLike {
  isRecognitionAvailable(): boolean;
  supportsOnDeviceRecognition(): boolean;
  getSupportedLocales(options: Record<string, never>): Promise<{ installedLocales: string[] }>;
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
  start(options: SpeechStartOptions): void;
  abort(): void;
  addListener<K extends keyof SpeechEventMap>(
    name: K,
    listener: (event: SpeechEventMap[K]) => void,
  ): { remove(): void };
}

const MAX_ALTERNATIVES = 5;
/** Used on the phone when no Philippine English model is installed (D4). */
const ON_DEVICE_FALLBACK_LANG = 'en-US';
/** How long a new session waits for a stopped one to report its end. */
export const END_WAIT_MS = 2_000;
/** On-device errors after which later sessions use the phone's speech service instead. */
const ON_DEVICE_REFUSALS: readonly string[] = ['language-not-supported', 'service-not-allowed'];

export function nativeErrorKind(code: string): RecognizerErrorKind {
  if (code === 'not-allowed') return 'blocked';
  if (code === 'no-speech' || code === 'speech-timeout') return 'noSpeech';
  if (code === 'service-not-allowed' || code === 'language-not-supported' || code === 'network') {
    return 'unavailable';
  }
  return 'failed';
}

function readAlternatives(event: SpeechEventMap['result']): string[] {
  return event.results
    .map((result) => result.transcript)
    .filter((transcript) => typeof transcript === 'string' && transcript.trim() !== '')
    .slice(0, MAX_ALTERNATIVES);
}

const normalLocale = (tag: string): string => tag.replace(/_/g, '-').toLowerCase();

/** The language to recognise on the phone itself, or null to use the phone's speech service. */
async function onDeviceLang(module: SpeechModuleLike, lang: string): Promise<string | null> {
  try {
    if (!module.supportsOnDeviceRecognition()) return null;
    const { installedLocales } = await module.getSupportedLocales({});
    const installed = new Set(installedLocales.map(normalLocale));
    return [lang, ON_DEVICE_FALLBACK_LANG].find((tag) => installed.has(normalLocale(tag))) ?? null;
  } catch {
    return null;
  }
}

async function permission(module: SpeechModuleLike): Promise<'granted' | 'blocked' | 'failed'> {
  try {
    return (await module.requestPermissionsAsync()).granted ? 'granted' : 'blocked';
  } catch {
    return 'failed';
  }
}

function isAvailable(module: SpeechModuleLike): boolean {
  try {
    return module.isRecognitionAvailable() === true;
  } catch {
    return false;
  }
}

interface Session {
  listeners: RecognizerListeners;
  isStopped: boolean;
  isRunning: boolean;
  hasEnded: boolean;
  subscriptions: { remove(): void }[];
}

export function createNativeRecognizer(module: SpeechModuleLike | null): Recognizer {
  if (!module || !isAvailable(module)) return UNSUPPORTED_RECOGNIZER;
  const speech = module;
  /** The latest session: preparing (permission, model check) or running. */
  let current: Session | null = null;
  /** The session the module is running; a new one starts only after it has ended. */
  let running: Session | null = null;
  let endWaiters: (() => void)[] = [];
  let isOnDeviceRefused = false;

  const finish = (session: Session) => {
    if (session.hasEnded) return;
    session.hasEnded = true;
    session.subscriptions.forEach((subscription) => subscription.remove());
    session.subscriptions = [];
    if (current === session) current = null;
    if (running === session) {
      running = null;
      const waiters = endWaiters;
      endWaiters = [];
      waiters.forEach((resolve) => resolve());
    }
    session.listeners.onEnd();
  };

  /** Resolves once no session is running, forcing a silent one to end after END_WAIT_MS. */
  const whenIdle = (): Promise<void> => {
    const previous = running;
    if (!previous) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(previous), END_WAIT_MS);
      endWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  };

  const subscribe = (session: Session, isOnDevice: boolean) => {
    const { listeners } = session;
    const live = () => !session.isStopped && !session.hasEnded;
    session.subscriptions = [
      speech.addListener('start', () => {
        if (live()) listeners.onStart();
      }),
      speech.addListener('result', (event) => {
        if (!live() || !event.isFinal) return;
        const alternatives = readAlternatives(event);
        if (alternatives.length > 0) listeners.onResult(alternatives);
        else listeners.onError('noSpeech');
      }),
      speech.addListener('nomatch', () => {
        if (live()) listeners.onError('noSpeech');
      }),
      speech.addListener('error', (event) => {
        // "aborted" after our own stop() is not an error.
        if (!live()) return;
        if (isOnDevice && ON_DEVICE_REFUSALS.includes(event.error)) isOnDeviceRefused = true;
        listeners.onError(nativeErrorKind(event.error));
      }),
      speech.addListener('end', () => finish(session)),
    ];
  };

  const run = async (session: Session) => {
    const allowed = await permission(speech);
    if (session.isStopped) return finish(session);
    if (allowed !== 'granted') {
      session.listeners.onError(allowed);
      return finish(session);
    }
    const deviceLang = isOnDeviceRefused ? null : await onDeviceLang(speech, session.listeners.lang);
    await whenIdle();
    if (session.isStopped) return finish(session);
    subscribe(session, deviceLang !== null);
    running = session;
    session.isRunning = true;
    try {
      speech.start({
        lang: deviceLang ?? session.listeners.lang,
        interimResults: false,
        continuous: false,
        maxAlternatives: MAX_ALTERNATIVES,
        requiresOnDeviceRecognition: deviceLang !== null,
        addsPunctuation: false,
        recordingOptions: { persist: false },
      });
    } catch {
      session.listeners.onError('failed');
      finish(session);
    }
  };

  const stop = () => {
    const session = current;
    if (!session || session.isStopped) return;
    session.isStopped = true;
    // A running session ends on the module's "end" event; one still preparing ends itself.
    if (session.isRunning) speech.abort();
  };

  const start = (listeners: RecognizerListeners) => {
    stop();
    const session: Session = { listeners, isStopped: false, isRunning: false, hasEnded: false, subscriptions: [] };
    current = session;
    run(session).catch(() => {
      if (!session.isStopped) session.listeners.onError('failed');
      finish(session);
    });
  };

  return { isSupported: true, start, stop };
}
