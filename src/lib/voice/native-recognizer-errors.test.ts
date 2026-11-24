import { createNativeRecognizer, nativeErrorKind, type SpeechModuleLike } from './native-recognizer';
import { fakeModule, listeners, settle } from './native-recognizer-test-helpers';

describe('on-device recognition (it-18 D4, sign-off 2)', () => {
  const onDevice = (installedLocales: string[], extra: Partial<SpeechModuleLike> = {}) =>
    fakeModule({
      supportsOnDeviceRecognition: () => true,
      getSupportedLocales: async () => ({ installedLocales }),
      ...extra,
    });

  it('stays on the phone when the Philippine English model is installed', async () => {
    const { module, started } = onDevice(['en_PH', 'fil-PH']);
    createNativeRecognizer(module).start(listeners());
    await settle();
    expect(started[0]).toMatchObject({ lang: 'en-PH', requiresOnDeviceRecognition: true });
  });

  it('falls back to the US English model on the phone before the phone service', async () => {
    const { module, started } = onDevice(['en-US']);
    createNativeRecognizer(module).start(listeners());
    await settle();
    expect(started[0]).toMatchObject({ lang: 'en-US', requiresOnDeviceRecognition: true });
  });

  it('uses the phone speech service when no English model is installed or the check fails', async () => {
    const none = onDevice(['ja-JP']);
    createNativeRecognizer(none.module).start(listeners());
    const failing = onDevice([], { getSupportedLocales: () => Promise.reject(new Error('package_not_found')) });
    createNativeRecognizer(failing.module).start(listeners());
    await settle();
    expect(none.started[0]).toMatchObject({ lang: 'en-PH', requiresOnDeviceRecognition: false });
    expect(failing.started[0]).toMatchObject({ lang: 'en-PH', requiresOnDeviceRecognition: false });
  });

  it('after the on-device model refuses the language, later sessions use the phone service', async () => {
    const { module, emit, started } = onDevice(['en-US']);
    const recognizer = createNativeRecognizer(module);
    const first = listeners();
    recognizer.start(first);
    await settle();
    emit('error', { error: 'language-not-supported' });
    emit('end', null);
    expect(first.onError).toHaveBeenCalledWith('unavailable');
    recognizer.start(listeners());
    await settle();
    expect(started[1]).toMatchObject({ lang: 'en-PH', requiresOnDeviceRecognition: false });
  });
});

describe('nativeErrorKind', () => {
  it.each([
    ['not-allowed', 'blocked'],
    ['no-speech', 'noSpeech'],
    ['speech-timeout', 'noSpeech'],
    ['service-not-allowed', 'unavailable'],
    ['language-not-supported', 'unavailable'],
    ['network', 'unavailable'],
    ['busy', 'failed'],
    ['audio-capture', 'failed'],
    ['aborted', 'failed'],
    ['something-new', 'failed'],
  ] as const)('%s is %s', (code, kind) => {
    expect(nativeErrorKind(code)).toBe(kind);
  });

  it('reports a native error during listening as its kind', async () => {
    const { module, emit } = fakeModule();
    const heard = listeners();
    createNativeRecognizer(module).start(heard);
    await settle();
    emit('error', { error: 'not-allowed' });
    expect(heard.onError).toHaveBeenCalledWith('blocked');
  });
});
