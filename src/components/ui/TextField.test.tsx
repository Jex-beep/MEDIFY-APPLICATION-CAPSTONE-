import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { palette } from '@/theme';
import { contrastRatio } from '@/theme/contrast';

import { TextField } from './TextField';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));

type Node = { parent: Node | null; props: Record<string, unknown> };

/** The live region the text sits in, if any. */
function liveRegionAround(node: Node | null): unknown {
  for (let current = node; current; current = current.parent) {
    if (current.props.accessibilityLiveRegion) return current.props.accessibilityLiveRegion;
  }
  return undefined;
}

describe('TextField (it-13 accessibility)', () => {
  it('is named by its label, and typing reaches the form', async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="Medicine name" value="" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText('Medicine name'), 'Metformin');
    expect(onChangeText).toHaveBeenCalledWith('Metformin');
  });

  it('an error is part of the name, marked invalid, and announced when it appears', async () => {
    await render(<TextField label="Medicine name" value="" onChangeText={jest.fn()} error="Enter the medicine name." />);
    const input = screen.getByLabelText('Medicine name. Enter the medicine name.');
    expect(input.props['aria-invalid']).toBe(true);
    expect(liveRegionAround(screen.getByText('Enter the medicine name.'))).toBe('polite');
  });

  it('the edge of the field is visible: at least 3:1 on the card and the page (WCAG 1.4.11)', async () => {
    await render(<TextField label="Medicine name" value="" onChangeText={jest.fn()} />);
    const box = screen.getByLabelText('Medicine name').parent;
    const edge = StyleSheet.flatten(box?.props.style).borderColor as string;
    expect(edge).toBe(palette.light.controlBorder);
    expect(contrastRatio(edge, palette.light.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(edge, palette.light.background)).toBeGreaterThanOrEqual(3);
  });
});
