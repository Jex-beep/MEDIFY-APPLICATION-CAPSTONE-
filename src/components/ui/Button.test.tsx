import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { contrastRatio } from '@/theme/contrast';

import { Button } from './Button';

describe('Button (it-13 accessibility)', () => {
  it('is a button named by its label, or by the longer spoken label', async () => {
    const onPress = jest.fn();
    await render(<Button label="I took this" accessibilityLabel="I took Metformin 500 mg" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'I took Metformin 500 mg' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disabled: says so, ignores presses, and its label still reads at 4.5:1', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" isDisabled onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    const background = StyleSheet.flatten(button.props.style).backgroundColor as string;
    const label = StyleSheet.flatten(screen.getByText('Save').props.style).color as string;
    expect(StyleSheet.flatten(button.props.style).opacity).toBeUndefined();
    expect(contrastRatio(label, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('busy: announced as busy and not pressable', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" isBusy onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is at least 48 high', async () => {
    await render(<Button label="Save" onPress={() => {}} />);
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Save' }).props.style).minHeight).toBeGreaterThanOrEqual(
      48,
    );
  });
});
