import { render } from '@testing-library/react-native';
import { useWindowDimensions } from 'react-native';

import { TextScaleProvider } from '@/theme';

import { AppIcon } from './AppIcon';

const mockSizes: number[] = [];
jest.mock('expo-symbols', () => ({
  SymbolView: ({ size }: { size: number }) => {
    mockSizes.push(size);
    return null;
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 400, height: 800, scale: 2, fontScale: 1 })),
}));

const NAME = { ios: 'clock', android: 'schedule', web: 'schedule' } as const;
const dims = useWindowDimensions as jest.MockedFunction<typeof useWindowDimensions>;

function store(value: string) {
  return { read: () => Promise.resolve(value), write: () => Promise.resolve() };
}

const lastSize = () => mockSizes[mockSizes.length - 1];

describe('AppIcon (it-19 D8)', () => {
  beforeEach(() => {
    mockSizes.length = 0;
    dims.mockReturnValue({ width: 400, height: 800, scale: 2, fontScale: 1 });
  });

  it('is the base size at the default text size', async () => {
    await render(<AppIcon name={NAME} size={20} tintColor="#000" />);
    expect(lastSize()).toBe(20);
  });

  it('follows the chosen text size', async () => {
    await render(
      <TextScaleProvider store={store('large')}>
        <AppIcon name={NAME} size={20} tintColor="#000" />
      </TextScaleProvider>,
    );
    expect(lastSize()).toBe(23);
  });

  it('adds the phone font scale, capped at 1.6 times', async () => {
    dims.mockReturnValue({ width: 400, height: 800, scale: 2, fontScale: 2 });
    await render(
      <TextScaleProvider store={store('extraLarge')}>
        <AppIcon name={NAME} size={20} tintColor="#000" />
      </TextScaleProvider>,
    );
    expect(lastSize()).toBe(32);
  });

  it('never passes maxSize', async () => {
    dims.mockReturnValue({ width: 400, height: 800, scale: 2, fontScale: 2 });
    await render(<AppIcon name={NAME} size={16} tintColor="#000" maxSize={18} />);
    expect(lastSize()).toBe(18);
  });
});
