import { createNativeRecognizer, END_WAIT_MS } from './native-recognizer';
import { fakeModule, final, listeners, settle } from './native-recognizer-test-helpers';

describe('createNativeRecognizer (it-18 D2)', () => {
  it('is unsupported without the module (Expo Go) or without a speech service', () => {
    expect(createNativeRecognizer(null).isSupported).toBe(false);
    const { module } = fakeModule({ isRecognitionAvailable: () => false });
    expect(createNativeRecognizer(module).isSupported).toBe(false);
    const throwing = fakeModule({
      isRecognitionAvailable: () => {
        throw new Error('no service');
      },
    });
    expect(createNativeRecognizer(throwing.module).isSupported).toBe(false);
  });

  it('asks for the microphone only on start, then listens once for one phrase, keeping no sound', async () => {
    const { module, started } = fakeModule();
    const recognizer = createNativeRecognizer(module);
    expect(recognizer.isSupported).toBe(true);
    expect(module.requestPermissionsAsync).not.toHaveBeenCalled();
    recognizer.start(listeners());
    await settle();
    expect(module.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(started).toEqual([
      {
        lang: 'en-PH',
        interimResults: false,
        continuous: false,
        maxAlternatives: 5,
        requiresOnDeviceRecognition: false,
        addsPunctuation: false,
        recordingOptions: { persist: false },
      },
    ]);
  });

  it('reports start, the final readings (most likely first) and the end', async () => {
    const { module, emit, listenerCount } = fakeModule();
    const heard = listeners();
    createNativeRecognizer(module).start(heard);
    await settle();
    emit('start', null);
    expect(heard.onStart).toHaveBeenCalledTimes(1);
    emit('result', { isFinal: false, results: [{ transcript: 'met' }] });
    expect(heard.onResult).not.toHaveBeenCalled();
    emit('result', final('metformin', ' ', 'met forming', 'a', 'b', 'c', 'd'));
    expect(heard.onResult).toHaveBeenCalledWith(['metformin', 'met forming', 'a', 'b', 'c']);
    emit('end', null);
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);
  });

  it('an empty final result or "nomatch" is "nothing heard"', async () => {
    const { module, emit } = fakeModule();
    const heard = listeners();
    const recognizer = createNativeRecognizer(module);
    recognizer.start(heard);
    await settle();
    emit('result', final('  '));
    emit('nomatch', null);
    expect(heard.onError.mock.calls).toEqual([['noSpeech'], ['noSpeech']]);
    expect(heard.onResult).not.toHaveBeenCalled();
  });

  it('a refused microphone is "blocked" and never starts the service', async () => {
    const { module } = fakeModule({ requestPermissionsAsync: async () => ({ granted: false }) });
    const heard = listeners();
    createNativeRecognizer(module).start(heard);
    await settle();
    expect(module.start).not.toHaveBeenCalled();
    expect(heard.onError).toHaveBeenCalledWith('blocked');
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
  });

  it('a permission request that fails is "failed" and never starts the service', async () => {
    const { module } = fakeModule({ requestPermissionsAsync: () => Promise.reject(new Error('x')) });
    const heard = listeners();
    createNativeRecognizer(module).start(heard);
    await settle();
    expect(module.start).not.toHaveBeenCalled();
    expect(heard.onError).toHaveBeenCalledWith('failed');
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
  });

  it('stop() during the permission prompt never opens the microphone', async () => {
    let grant: (value: { granted: boolean }) => void = () => undefined;
    const { module } = fakeModule({ requestPermissionsAsync: () => new Promise((resolve) => (grant = resolve)) });
    const heard = listeners();
    const recognizer = createNativeRecognizer(module);
    recognizer.start(heard);
    recognizer.stop();
    grant({ granted: true });
    await settle();
    expect(module.start).not.toHaveBeenCalled();
    expect(module.abort).not.toHaveBeenCalled();
    expect(heard.onError).not.toHaveBeenCalled();
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
  });

  it('a start() that throws is "failed" and ends', async () => {
    const { module, listenerCount } = fakeModule({
      start: jest.fn(() => {
        throw new Error('busy');
      }),
    });
    const heard = listeners();
    createNativeRecognizer(module).start(heard);
    await settle();
    expect(heard.onError).toHaveBeenCalledWith('failed');
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);
  });

  it('stop() while listening aborts; the "aborted" error and late results are not reported', async () => {
    const { module, emit } = fakeModule();
    const heard = listeners();
    const recognizer = createNativeRecognizer(module);
    recognizer.start(heard);
    await settle();
    recognizer.stop();
    recognizer.stop();
    expect(module.abort).toHaveBeenCalledTimes(1);
    emit('error', { error: 'aborted' });
    emit('result', final('metformin'));
    emit('start', null);
    emit('end', null);
    expect(heard.onError).not.toHaveBeenCalled();
    expect(heard.onResult).not.toHaveBeenCalled();
    expect(heard.onStart).not.toHaveBeenCalled();
    expect(heard.onEnd).toHaveBeenCalledTimes(1);
  });

  it('a new session waits for the stopped one to end, so its events never mix', async () => {
    const { module, emit } = fakeModule();
    const recognizer = createNativeRecognizer(module);
    const first = listeners();
    const second = listeners();
    recognizer.start(first);
    await settle();
    recognizer.start(second);
    await settle();
    expect(module.abort).toHaveBeenCalledTimes(1);
    expect(module.start).toHaveBeenCalledTimes(1);
    emit('end', null); // the first session's end
    await settle();
    expect(first.onEnd).toHaveBeenCalledTimes(1);
    expect(second.onEnd).not.toHaveBeenCalled();
    expect(module.start).toHaveBeenCalledTimes(2);
    emit('result', final('amlodipine'));
    expect(first.onResult).not.toHaveBeenCalled();
    expect(second.onResult).toHaveBeenCalledWith(['amlodipine']);
  });

  it('if a stopped session never ends, the next one starts after END_WAIT_MS', async () => {
    jest.useFakeTimers();
    try {
      const { module } = fakeModule();
      const recognizer = createNativeRecognizer(module);
      const first = listeners();
      recognizer.start(first);
      await settle();
      recognizer.start(listeners());
      await settle();
      expect(module.start).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(END_WAIT_MS);
      await settle();
      expect(first.onEnd).toHaveBeenCalledTimes(1);
      expect(module.start).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
