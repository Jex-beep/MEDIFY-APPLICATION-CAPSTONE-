import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { createRecognizer, UNSUPPORTED_RECOGNIZER } from './recognizer';
import { fakeModule } from './native-recognizer-test-helpers';
import type { SpeechEventMap, SpeechModuleLike } from './native-recognizer';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));

const requireOptional = requireOptionalNativeModule as jest.MockedFunction<
  typeof requireOptionalNativeModule
>;

function setPlatform(os: typeof Platform.OS): void {
  jest.replaceProperty(Platform, 'OS', os);
}

describe('createRecognizer (it-18 D5)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    requireOptional.mockReset();
  });

  it('uses the phone speech module on Android when the build includes it', () => {
    setPlatform('android');
    const { module } = fakeModule();
    requireOptional.mockReturnValue(module);

    const recognizer = createRecognizer();

    expect(requireOptional).toHaveBeenCalledWith('ExpoSpeechRecognition');
    expect(recognizer.isSupported).toBe(true);
  });

  it('shows no voice control on Android when the module is missing (Expo Go)', () => {
    setPlatform('android');
    requireOptional.mockReturnValue(null);

    const recognizer = createRecognizer();

    expect(recognizer.isSupported).toBe(false);
  });

  it('shows no voice control on Android when the phone has no speech service', () => {
    setPlatform('android');
    const { module } = fakeModule({ isRecognitionAvailable: () => false });
    requireOptional.mockReturnValue(module);

    expect(createRecognizer().isSupported).toBe(false);
  });

  it('never loads the speech module on iOS', () => {
    setPlatform('ios');

    const recognizer = createRecognizer();

    expect(recognizer).toBe(UNSUPPORTED_RECOGNIZER);
    expect(requireOptional).not.toHaveBeenCalled();
  });

  it('shows no voice control when loading the module throws', () => {
    setPlatform('android');
    requireOptional.mockImplementation(() => {
      throw new Error('native module failed to load');
    });

    expect(createRecognizer().isSupported).toBe(false);
  });
});

/**
 * Compile-time check: the pinned package's own types still fit the port Medify uses (tsc fails
 * here if an upgrade renames or reshapes a method or an event). Type-only, so jest loads nothing.
 */
type PackageModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
type PackageEvents = import('expo-speech-recognition').ExpoSpeechRecognitionNativeEventMap;
type Fits<T extends U, U> = T;
export type PackageFitsPort = [
  Fits<Omit<PackageModule, 'addListener'>, Omit<SpeechModuleLike, 'addListener'>>,
  Fits<PackageEvents['result'], SpeechEventMap['result']>,
  Fits<PackageEvents['error'], SpeechEventMap['error']>,
  Fits<PackageEvents['start'], SpeechEventMap['start']>,
  Fits<PackageEvents['end'], SpeechEventMap['end']>,
  Fits<PackageEvents['nomatch'], SpeechEventMap['nomatch']>,
];
