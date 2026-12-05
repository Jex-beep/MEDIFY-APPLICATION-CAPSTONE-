import { render, screen } from '@testing-library/react-native';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { TextScaleProvider } from '@/theme';

import { NAV_ITEMS } from './nav-items';
import { TabButton } from './TabButton';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const dims = useWindowDimensions as jest.MockedFunction<typeof useWindowDimensions>;
const EXTRA_LARGE = { read: () => Promise.resolve('extraLarge'), write: () => Promise.resolve() };

async function renderTabs() {
  await render(
    <TextScaleProvider store={EXTRA_LARGE}>
      {NAV_ITEMS.map((item) => (
        <TabButton key={item.name} label={item.label} icon={item.icon} isWide={false} />
      ))}
    </TextScaleProvider>,
  );
}

function labelOf(name: string) {
  const text = screen.getByText(name);
  return { fontSize: StyleSheet.flatten(text.props.style).fontSize as number, multiplier: text.props.maxFontSizeMultiplier };
}

describe('TabButton labels never cut off (it-19 review)', () => {
  it('at 360 dp, Extra large and a 1.3 phone font scale, every label stays at 14 × 1.0', async () => {
    dims.mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1.3 });
    await renderTabs();
    for (const item of NAV_ITEMS) {
      const { fontSize, multiplier } = labelOf(item.label);
      expect(fontSize).toBeLessThanOrEqual(14);
      expect(multiplier).toBe(1);
    }
  });

  it('from 412 dp, labels grow up to the tab label cap of 1.2', async () => {
    dims.mockReturnValue({ width: 412, height: 915, scale: 3, fontScale: 1 });
    await renderTabs();
    const { fontSize, multiplier } = labelOf(NAV_ITEMS[0].label);
    expect(fontSize).toBeCloseTo(14 * 1.2);
    expect(multiplier).toBe(1);
  });
});
