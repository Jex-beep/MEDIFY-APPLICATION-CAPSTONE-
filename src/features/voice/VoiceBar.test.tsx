import { fireEvent, render, screen } from '@testing-library/react-native';

import { VOICE_COPY } from '@/domain/voice-copy';

import { VoiceBar } from './VoiceBar';

async function renderBar(overrides: Partial<Parameters<typeof VoiceBar>[0]> = {}) {
  const onStart = jest.fn();
  const onStop = jest.fn();
  const view = await render(
    <VoiceBar state="idle" heardName={null} onStart={onStart} onStop={onStop} {...overrides} />,
  );
  return { onStart, onStop, view };
}

describe('VoiceBar (184, it-12 D12)', () => {
  it('idle: one "Say a medicine" button and no privacy line yet', async () => {
    await renderBar();
    expect(screen.getByRole('button', { name: VOICE_COPY.startLabel })).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.start)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacy)).toBeNull();
  });

  it('the first press only shows the privacy line; the next press starts listening', async () => {
    const { onStart } = await renderBar();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.privacyThenPress)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(VOICE_COPY.privacyThenPress)).toBeNull();
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
  });

  it('keeps the privacy line, without "press again", while listening and after', async () => {
    const { view, onStart, onStop } = await renderBar();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    await view.rerender(<VoiceBar state="listening" heardName={null} onStart={onStart} onStop={onStop} />);
    expect(screen.getByText(VOICE_COPY.privacy)).toBeTruthy();
    expect(screen.queryByText(VOICE_COPY.privacyThenPress)).toBeNull();
    await view.rerender(<VoiceBar state="idle" heardName={null} onStart={onStart} onStop={onStop} />);
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    expect(onStart).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(VOICE_COPY.privacyThenPress)).toBeNull();
  });

  it('listening: the "Listening…" line, the hint and Stop', async () => {
    const { onStop } = await renderBar({ state: 'listening' });
    expect(screen.getByText(VOICE_COPY.listening)).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.listeningHint)).toBeTruthy();
    expect(screen.queryByRole('button', { name: VOICE_COPY.startLabel })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.stop }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('shows the heard medicine on the right while its prompt is open', async () => {
    await renderBar({ heardName: 'Metformin' });
    expect(screen.getByText('Metformin')).toBeTruthy();
  });
});
