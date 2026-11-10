import { render, screen } from '@testing-library/react-native';

import { gridCells } from '@/domain/record-patterns';

import { PeriodGrid } from './PeriodGrid';

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const cells = gridCells(
  [
    { day: '2026-09-17', period: 'morning', onTime: 1, late: 0, skipped: 0, notConfirmed: 1 },
    { day: '2026-09-14', period: 'evening', onTime: 1, late: 1, skipped: 0, notConfirmed: 0 },
  ],
  WEEK,
);

describe('PeriodGrid (159)', () => {
  it('labels every cell and marks not-confirmed ones in text too', async () => {
    await render(<PeriodGrid cells={cells} width={800} />);
    expect(screen.getByTestId('period-grid')).toBeTruthy();
    expect(screen.getByLabelText('Thursday morning: 1 of 2 taken, 1 not confirmed')).toBeTruthy();
    expect(screen.getByLabelText('Monday evening: 2 of 2 taken')).toBeTruthy();
    expect(screen.getByLabelText('Sunday afternoon: no doses due')).toBeTruthy();
    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByText('Mon')).toBeTruthy();
  });

  it('uses two-letter days under 400 and turns under 360', async () => {
    await render(<PeriodGrid cells={cells} width={380} />);
    expect(screen.getByText('Mo')).toBeTruthy();
    await render(<PeriodGrid cells={cells} width={320} />);
    expect(screen.getByTestId('period-grid-transposed')).toBeTruthy();
    expect(screen.getByLabelText('Thursday morning: 1 of 2 taken, 1 not confirmed')).toBeTruthy();
    expect(screen.getByText('Mor')).toBeTruthy();
  });
});
