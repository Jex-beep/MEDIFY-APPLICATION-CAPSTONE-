import type { SpeechEventMap, SpeechModuleLike, SpeechStartOptions } from './native-recognizer';
import type { RecognizerListeners } from './recognizer';

type EventName = keyof SpeechEventMap;
type Handler = (event: never) => void;

/** A speech module the test drives by hand: events go to whoever is subscribed. */
export function fakeModule(overrides: Partial<SpeechModuleLike> = {}) {
  const handlers = new Map<EventName, Set<Handler>>();
  const started: SpeechStartOptions[] = [];
  const module: SpeechModuleLike & { abort: jest.Mock; start: jest.Mock } = {
    isRecognitionAvailable: () => true,
    supportsOnDeviceRecognition: () => false,
    getSupportedLocales: async () => ({ installedLocales: [] }),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
    start: jest.fn((options: SpeechStartOptions) => {
      started.push(options);
    }),
    abort: jest.fn(),
    addListener: (name, handler) => {
      const set = handlers.get(name) ?? new Set<Handler>();
      handlers.set(name, set);
      set.add(handler as Handler);
      return { remove: () => set.delete(handler as Handler) };
    },
    ...overrides,
  } as SpeechModuleLike & { abort: jest.Mock; start: jest.Mock };
  const emit = <K extends EventName>(name: K, event: SpeechEventMap[K]) => {
    [...(handlers.get(name) ?? [])].forEach((handler) => (handler as (e: SpeechEventMap[K]) => void)(event));
  };
  const listenerCount = () => [...handlers.values()].reduce((sum, set) => sum + set.size, 0);
  return { module, emit, started, listenerCount };
}

export function listeners(): RecognizerListeners & Record<'onStart' | 'onResult' | 'onError' | 'onEnd', jest.Mock> {
  return { lang: 'en-PH', onStart: jest.fn(), onResult: jest.fn(), onError: jest.fn(), onEnd: jest.fn() };
}

/** Lets the permission and locale promises settle. */
export async function settle() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

export const final = (...transcripts: string[]) => ({ isFinal: true, results: transcripts.map((transcript) => ({ transcript })) });

