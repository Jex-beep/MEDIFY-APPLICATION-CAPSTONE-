import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { VOICE_COPY } from '@/domain/voice-copy';

import { VoiceBar } from './VoiceBar';
import type { VoiceHelpPref } from './voice-help-pref';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));

function fakePref(isHidden = false): VoiceHelpPref & { hide: jest.Mock } {
  return { isHidden: jest.fn(async () => isHidden), hide: jest.fn(async () => undefined) };
}

async function renderBar(overrides: Partial<Parameters<typeof VoiceBar>[0]> = {}) {
  const onStart = jest.fn();
  const onStop = jest.fn();
  const helpPref = overrides.helpPref ?? fakePref();
  const view = await render(
    <VoiceBar state="idle" heardName={null} onStart={onStart} onStop={onStop} accountId="acct-1" helpPref={helpPref} {...overrides} />,
  );
  return { onStart, onStop, view, helpPref };
}

const mic = () => screen.getByRole('button', { name: VOICE_COPY.startLabel });

describe('VoiceBar (184, it-12 D12, it-19 F5)', () => {
  // The browser wording; the phone wording is checked below (it-18 D6).
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it('idle: a round mic button of at least 48 dp, an "About voice" button, and no help yet', async () => {
    await renderBar();
    const style = StyleSheet.flatten(mic().props.style);
    expect(style.width).toBeGreaterThanOrEqual(48);
    expect(style.height).toBeGreaterThanOrEqual(48);
    expect(screen.getByRole('button', { name: VOICE_COPY.aboutVoice })).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.start)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
  });

  it('on a fresh device the first press shows the help and does not listen; the next press does', async () => {
    const { onStart } = await renderBar();
    await fireEvent.press(mic());
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.privacyThenPress)).toBeTruthy();
    expect(screen.getByRole('button', { name: VOICE_COPY.gotIt })).toBeTruthy();
    await fireEvent.press(mic());
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(VOICE_COPY.privacyThenPress)).toBeNull();
  });

  it('"Got it" hides the help and remembers it on this device', async () => {
    const { helpPref } = await renderBar();
    await fireEvent.press(mic());
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.gotIt }));
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
    expect(helpPref.hide).toHaveBeenCalledTimes(1);
  });

  it('once the help was closed on this device, the first press listens', async () => {
    const { onStart } = await renderBar({ helpPref: fakePref(true) });
    await fireEvent.press(mic());
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
  });

  it('"About voice" opens the help again, and "Got it" closes it', async () => {
    const { onStart } = await renderBar({ helpPref: fakePref(true) });
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.aboutVoice }));
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacyThenPress)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.gotIt }));
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
    expect(onStart).not.toHaveBeenCalled();
  });

  it('the help is a polite status region', async () => {
    await renderBar();
    await fireEvent.press(mic());
    expect(screen.getByTestId('voice-help').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByTestId('voice-help').props.role).toBe('status');
  });

  it('listening: the "Listening…" line, the hint and Stop', async () => {
    const { onStop } = await renderBar({ state: 'listening' });
    expect(screen.getByText(VOICE_COPY.listening)).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.listeningHint)).toBeTruthy();
    expect(screen.queryByRole('button', { name: VOICE_COPY.startLabel })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.stop }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('shows the heard medicine beside the mic while its prompt is open', async () => {
    await renderBar({ heardName: 'Metformin' });
    expect(screen.getByText('Metformin')).toBeTruthy();
  });
});

describe('VoiceBar privacy line by platform (it-18 D6)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('on the Android app, the first press shows the phone privacy line, not the browser one', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const { onStart } = await renderBar();
    await fireEvent.press(mic());
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByText(VOICE_COPY.privacyPhone)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
    expect(screen.getByText(VOICE_COPY.privacyThenPress)).toBeTruthy();
  });

  it('in the browser, the first press shows the browser privacy line, not the phone one', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await renderBar();
    await fireEvent.press(mic());
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacyPhone)).toBeNull();
  });
});
