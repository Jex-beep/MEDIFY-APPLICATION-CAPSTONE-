import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { palette } from '@/theme';
import { contrastRatio } from '@/theme/contrast';

import { MED_ID, supplyItem } from './supply-test-items';
import { ThresholdPicker, thresholdOptions } from './ThresholdPicker';

describe('ThresholdPicker (it-5 D10)', () => {
  it('the select shows its edge like a text field, at least 3:1 (it-13, WCAG 1.4.11)', async () => {
    await render(<ThresholdPicker item={supplyItem()} setThreshold={jest.fn()} onSavedNotRefreshed={jest.fn()} />);
    const select = screen.getByRole('button', { name: 'Warn me for Metformin: 3 days before it runs out' });
    const edge = StyleSheet.flatten(select.props.style).borderColor as string;
    expect(edge).toBe(palette.light.controlBorder);
    expect(contrastRatio(edge, palette.light.surface)).toBeGreaterThanOrEqual(3);
  });

  it('Save calls setThreshold(id, 5) once and closes', async () => {
    let finish: (v: { ok: true; data: ReturnType<typeof supplyItem> }) => void = () => undefined;
    const setThreshold = jest.fn(
      () => new Promise<{ ok: true; data: ReturnType<typeof supplyItem> }>((resolve) => (finish = resolve)),
    );
    await render(<ThresholdPicker item={supplyItem()} setThreshold={setThreshold} onSavedNotRefreshed={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Warn me for Metformin: 3 days before it runs out' }));
    expect(screen.getByRole('radio', { name: '3 days before it runs out (recommended)' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '5 days before it runs out' }));
    const save = screen.getByRole('button', { name: 'Save' });
    await fireEvent.press(save);
    await fireEvent.press(save);
    finish({ ok: true, data: supplyItem({ thresholdDays: 5 }) });
    await screen.findByRole('button', { name: /Warn me for Metformin/ });
    expect(setThreshold).toHaveBeenCalledTimes(1);
    expect(setThreshold).toHaveBeenCalledWith(MED_ID, 5);
  });

  it('shows an inline error and stays open', async () => {
    const setThreshold = jest.fn(async () => ({
      ok: false as const,
      error: { code: 'NETWORK' as const, message: 'We could not reach Medify, so this may not have been saved.' },
    }));
    await render(<ThresholdPicker item={supplyItem()} setThreshold={setThreshold} onSavedNotRefreshed={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: /Warn me for Metformin/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('We could not reach Medify, so this may not have been saved.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '3 days before it runs out (recommended)' })).toBeTruthy();
  });

  it('SAVED_NOT_REFRESHED closes the dialog and hands the message to the card', async () => {
    const message = 'Saved, but Supply could not refresh. Reopen this screen to see the new count.';
    const setThreshold = jest.fn(async () => ({ ok: false as const, error: { code: 'SAVED_NOT_REFRESHED' as const, message } }));
    const onSavedNotRefreshed = jest.fn();
    await render(<ThresholdPicker item={supplyItem()} setThreshold={setThreshold} onSavedNotRefreshed={onSavedNotRefreshed} />);
    await fireEvent.press(screen.getByRole('button', { name: /Warn me for Metformin/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onSavedNotRefreshed).toHaveBeenCalledWith(message);
    expect(screen.queryByRole('radio', { name: '3 days before it runs out (recommended)' })).toBeNull();
  });

  it('a stored value outside 2/3/5/7 is listed and selected', async () => {
    await render(<ThresholdPicker item={supplyItem({ thresholdDays: 10 })} setThreshold={jest.fn()} onSavedNotRefreshed={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Warn me for Metformin: 10 days before it runs out' }));
    expect(screen.getByRole('radio', { name: '10 days before it runs out' }).props.accessibilityState).toEqual({ checked: true });
    expect(thresholdOptions(10).map((o) => o.value)).toEqual(['2', '3', '5', '7', '10']);
    expect(thresholdOptions(3).map((o) => o.value)).toEqual(['2', '3', '5', '7']);
  });
});
