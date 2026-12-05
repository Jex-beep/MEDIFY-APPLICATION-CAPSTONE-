import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { DevicePrefPort } from '@/lib/device-prefs';
import { TextScaleProvider } from '@/theme';

import { textSizeStore } from './text-size-store';
import { TEXT_SIZE_COPY, TextSizeCard } from './TextSizeCard';

function fakePort(initial: Record<string, string> = {}) {
  const stored: Record<string, string> = { ...initial };
  const port: DevicePrefPort = {
    read: jest.fn(async (key) => stored[key] ?? null),
    write: jest.fn(async (key, value) => {
      stored[key] = value;
    }),
  };
  return { port, stored };
}

async function renderCard(port: DevicePrefPort) {
  await render(
    <TextScaleProvider store={textSizeStore(port)}>
      <TextSizeCard />
    </TextScaleProvider>,
  );
}

const sampleSize = () => StyleSheet.flatten(screen.getByTestId('text-size-sample').props.style).fontSize;

describe('TextSizeCard (it-19 F10)', () => {
  it('lists the four sizes with Default chosen on a fresh device', async () => {
    await renderCard(fakePort().port);
    for (const name of ['Small', 'Default', 'Large', 'Extra large']) {
      expect(screen.getByRole('radio', { name })).toBeTruthy();
    }
    expect(screen.getByRole('radio', { name: 'Default' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText(TEXT_SIZE_COPY.note)).toBeTruthy();
    expect(sampleSize()).toBe(16);
  });

  it('choosing Extra large saves it on this device and the sample grows at once', async () => {
    const { port, stored } = fakePort();
    await renderCard(port);
    await fireEvent.press(screen.getByRole('radio', { name: 'Extra large' }));
    expect(port.write).toHaveBeenCalledWith('medify.display.textSize', 'extraLarge');
    expect(stored['medify.display.textSize']).toBe('extraLarge');
    expect(sampleSize()).toBeCloseTo(16 * 1.3);
    expect(screen.getByRole('radio', { name: 'Extra large' }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('starts at the size stored on this device', async () => {
    await renderCard(fakePort({ 'medify.display.textSize': 'large' }).port);
    expect(screen.getByRole('radio', { name: 'Large' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(sampleSize()).toBeCloseTo(16 * 1.15);
  });

  it('still applies the choice when it cannot be saved', async () => {
    const { port } = fakePort();
    (port.write as jest.Mock).mockRejectedValueOnce(new Error('store failed'));
    await renderCard(port);
    await fireEvent.press(screen.getByRole('radio', { name: 'Small' }));
    expect(sampleSize()).toBeCloseTo(16 * 0.9);
  });
});
