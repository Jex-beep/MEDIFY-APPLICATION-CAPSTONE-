import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { VOICE_COPY } from '@/domain/voice-copy';
import type { Recognizer, RecognizerListeners } from '@/lib/voice/recognizer';

import { LISTEN_TIMEOUT_MS, START_TIMEOUT_MS, useVoice, VOICE_LANG } from './use-voice';

/** A recognizer the test drives by hand. */
function fakeRecognizer(isSupported = true) {
  const sessions: RecognizerListeners[] = [];
  const recognizer: Recognizer & { stop: jest.Mock; start: jest.Mock } = {
    isSupported,
    start: jest.fn((listeners: RecognizerListeners) => {
      sessions.push(listeners);
    }),
    stop: jest.fn(),
  };
  return { recognizer, last: () => sessions[sessions.length - 1] };
}

async function setup(isSupported = true) {
  const fake = fakeRecognizer(isSupported);
  const onHeard = jest.fn();
  const onNotice = jest.fn();
  const hook = await renderHook(() => useVoice({ onHeard, onNotice }, fake.recognizer));
  return { ...fake, onHeard, onNotice, hook };
}

describe('useVoice (it-12 D12)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('is idle until start, then listens in Philippine English', async () => {
    const { hook, recognizer, last } = await setup();
    expect(hook.result.current.state).toBe('idle');
    expect(recognizer.start).not.toHaveBeenCalled();
    await act(async () => hook.result.current.start());
    expect(hook.result.current.state).toBe('listening');
    expect(last().lang).toBe(VOICE_LANG);
    expect(VOICE_LANG).toBe('en-PH');
  });

  it('hands the first result to onHeard and goes back to idle', async () => {
    const { hook, last, onHeard, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => last().onResult(['metformin', 'met forming']));
    expect(onHeard).toHaveBeenCalledWith(['metformin', 'met forming']);
    expect(onNotice).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('idle');
    // The end event that follows changes nothing.
    await act(async () => last().onEnd());
    expect(hook.result.current.state).toBe('idle');
  });

  it('stops ten seconds after listening began with the "did not hear anything" notice', async () => {
    const { hook, recognizer, last, onHeard, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    // A permission prompt before listening does not eat into the ten seconds (it-18 D3).
    await act(async () => jest.advanceTimersByTime(LISTEN_TIMEOUT_MS * 2));
    expect(hook.result.current.state).toBe('listening');
    await act(async () => last().onStart());
    await act(async () => jest.advanceTimersByTime(LISTEN_TIMEOUT_MS - 1));
    expect(hook.result.current.state).toBe('listening');
    await act(async () => jest.advanceTimersByTime(1));
    expect(LISTEN_TIMEOUT_MS).toBe(10_000);
    expect(hook.result.current.state).toBe('idle');
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    expect(onNotice).toHaveBeenCalledWith(VOICE_COPY.noSpeech);
    // A result arriving after the timeout is ignored.
    await act(async () => last().onResult(['metformin']));
    expect(onHeard).not.toHaveBeenCalled();
  });

  it('gives up with the "problem" notice if listening never begins (it-18 D3)', async () => {
    const { hook, recognizer, last, onHeard, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => jest.advanceTimersByTime(START_TIMEOUT_MS - 1));
    expect(hook.result.current.state).toBe('listening');
    await act(async () => jest.advanceTimersByTime(1));
    expect(START_TIMEOUT_MS).toBe(30_000);
    expect(hook.result.current.state).toBe('idle');
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    expect(onNotice).toHaveBeenCalledWith(VOICE_COPY.failed);
    // A late start and result from that session change nothing.
    await act(async () => last().onStart());
    await act(async () => last().onResult(['metformin']));
    await act(async () => jest.advanceTimersByTime(LISTEN_TIMEOUT_MS));
    expect(onHeard).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledTimes(1);
  });

  it('a start reported by a finished session does not restart the timer', async () => {
    const { hook, recognizer, last, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    const first = last();
    await act(async () => hook.result.current.stop());
    await act(async () => first.onStart());
    await act(async () => jest.advanceTimersByTime(START_TIMEOUT_MS));
    expect(onNotice).not.toHaveBeenCalled();
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['web', 'noSpeech', VOICE_COPY.noSpeech],
    ['web', 'blocked', VOICE_COPY.micBlocked],
    ['web', 'unavailable', VOICE_COPY.unavailable],
    ['web', 'failed', VOICE_COPY.failed],
    ['android', 'noSpeech', VOICE_COPY.noSpeech],
    ['android', 'blocked', VOICE_COPY.micBlockedPhone],
    ['android', 'unavailable', VOICE_COPY.unavailable],
    ['android', 'failed', VOICE_COPY.failed],
  ] as const)('on %s, turns the %s error into its notice (it-18 D6)', async (os, kind, message) => {
    jest.replaceProperty(Platform, 'OS', os);
    const { hook, last, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => last().onError(kind));
    expect(onNotice).toHaveBeenCalledWith(message);
    expect(hook.result.current.state).toBe('idle');
  });

  it('Stop ends listening without a notice, and ignores what comes after', async () => {
    const { hook, recognizer, last, onHeard, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => hook.result.current.stop());
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state).toBe('idle');
    await act(async () => last().onResult(['metformin']));
    await act(async () => jest.advanceTimersByTime(START_TIMEOUT_MS));
    expect(onHeard).not.toHaveBeenCalled();
    expect(onNotice).not.toHaveBeenCalled();
  });

  it('a second start while listening does not start again', async () => {
    const { hook, recognizer } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => hook.result.current.start());
    expect(recognizer.start).toHaveBeenCalledTimes(1);
  });

  it('the recognizer ending by itself goes back to idle without a notice', async () => {
    const { hook, last, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => last().onEnd());
    expect(hook.result.current.state).toBe('idle');
    await act(async () => jest.advanceTimersByTime(START_TIMEOUT_MS));
    expect(onNotice).not.toHaveBeenCalled();
  });

  it('does nothing where there is no recognizer', async () => {
    const { hook, recognizer } = await setup(false);
    expect(hook.result.current.isSupported).toBe(false);
    await act(async () => hook.result.current.start());
    expect(recognizer.start).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('idle');
  });

  it('stops listening and its timer on unmount', async () => {
    const { hook, recognizer, onNotice } = await setup();
    await act(async () => hook.result.current.start());
    await act(async () => hook.unmount());
    expect(recognizer.stop).toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(START_TIMEOUT_MS));
    expect(onNotice).not.toHaveBeenCalled();
  });
});
