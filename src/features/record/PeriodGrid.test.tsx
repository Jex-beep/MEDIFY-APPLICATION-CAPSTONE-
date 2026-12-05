import { fireEvent, render, screen } from '@testing-library/react-native';

import { gridCells } from '@/domain/record-patterns';
import { TextScaleProvider } from '@/theme';

import { PeriodGrid } from './PeriodGrid';

// The jest preset reports a font scale of 2; use a phone at its default size.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 400, height: 800, scale: 2, fontScale: 1 }),
}));

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const cells = gridCells(
  [
    { day: '2026-09-17', period: 'morning', onTime: 1, late: 0, skipped: 0, notConfirmed: 1 },
    { day: '2026-09-14', period: 'evening', onTime: 1, late: 1, skipped: 0, notConfirmed: 0 },
  ],
  WEEK,
);

async function layout(width: number) {
  await fireEvent(screen.getByTestId('period-grid-frame'), 'layout', {
    nativeEvent: { layout: { width, height: 300, x: 0, y: 0 } },
  });
}

function expectSameLabels() {
  expect(screen.getByLabelText('Thursday morning: 1 of 2 taken, 1 not confirmed')).toBeTruthy();
  expect(screen.getByLabelText('Monday evening: 2 of 2 taken')).toBeTruthy();
  expect(screen.getByLabelText('Sunday afternoon: no doses due')).toBeTruthy();
}

describe('PeriodGrid (159, it-19 F9)', () => {
  it('is a table on a wide card, with every cell labelled', async () => {
    await render(<PeriodGrid cells={cells} />);
    await layout(800);
    expect(screen.getByTestId('period-grid')).toBeTruthy();
    expectSameLabels();
    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByText('Mon')).toBeTruthy();
  });

  it('is a table at exactly 560', async () => {
    await render(<PeriodGrid cells={cells} />);
    await layout(560);
    expect(screen.getByTestId('period-grid')).toBeTruthy();
  });

  it('stacks below 560: each period name whole, once, above its days', async () => {
    await render(<PeriodGrid cells={cells} />);
    await layout(559);
    expect(screen.getByTestId('period-grid-stacked')).toBeTruthy();
    for (const name of ['Morning', 'Afternoon', 'Evening']) expect(screen.getAllByText(name)).toHaveLength(1);
    expect(screen.queryByText('Mor')).toBeNull();
    expect(screen.getAllByText('Mo')).toHaveLength(3);
    expectSameLabels();
  });

  it('keeps all 21 cells, labelled as before', async () => {
    await render(<PeriodGrid cells={cells} />);
    await layout(296);
    expect(screen.getAllByLabelText(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) /)).toHaveLength(21);
  });

  it('a large text size picks the stacked layout on a card that is wide at default', async () => {
    const store = { read: () => Promise.resolve('extraLarge'), write: () => Promise.resolve() };
    await render(
      <TextScaleProvider store={store}>
        <PeriodGrid cells={cells} />
      </TextScaleProvider>,
    );
    await layout(640);
    expect(screen.getByTestId('period-grid-stacked')).toBeTruthy();
  });

  it('a long count ("10/12") is never cut: it shrinks a little on the phone and the days wrap', async () => {
    const busy = gridCells(
      [{ day: '2026-09-15', period: 'morning', onTime: 10, late: 0, skipped: 0, notConfirmed: 2 }],
      WEEK,
    );
    await render(<PeriodGrid cells={busy} />);
    await layout(296);
    const count = screen.getByText('10/12');
    expect(count.props.numberOfLines).toBe(1);
    expect(count.props.adjustsFontSizeToFit).toBe(true);
    expect(count.props.minimumFontScale).toBe(0.75);
  });
});
