import { render, screen } from '@testing-library/react-native';

import { historyRow } from '@/domain/test-helpers';

import { HistoryRowItem } from './HistoryRowItem';
import { OutcomeChip } from './OutcomeChip';

const intake = historyRow({
  day: '2026-11-12',
  outcome: 'asNeeded',
  medicationName: 'Paracetamol',
  localTime: '14:05',
  confirmedDay: '2026-11-12',
  confirmedTime: '14:05',
});

describe('OutcomeChip', () => {
  it.each([
    ['onTime', 'Taken'],
    ['late', 'Confirmed late'],
    ['skipped', 'Skipped on purpose'],
    ['notConfirmed', 'Not confirmed'],
    ['asNeeded', 'As needed'],
  ] as const)('%s reads "%s"', async (outcome, label) => {
    await render(<OutcomeChip outcome={outcome} />);
    expect(screen.getByText(label)).toBeTruthy();
  });
});

// Times contain non-breaking spaces, which RNTL normalises to plain spaces.
describe('HistoryRowItem with an as-needed intake (it-9 D6)', () => {
  it('mobile: the chip and "Taken at", with no due time', async () => {
    await render(<HistoryRowItem row={intake} isWide={false} />);
    expect(screen.getByText('As needed')).toBeTruthy();
    expect(screen.getByText('Taken at 2:05 pm, 12 Nov')).toBeTruthy();
    expect(screen.queryByText(/Due/)).toBeNull();
  });

  it('wide: "As needed" in the Scheduled cell and the time it was taken', async () => {
    await render(<HistoryRowItem row={intake} isWide />);
    expect(screen.getAllByText('As needed')).toHaveLength(2);
    expect(screen.getByText('2:05 pm')).toBeTruthy();
  });

  it('wide: a scheduled dose keeps its time and day', async () => {
    await render(<HistoryRowItem row={historyRow({ day: '2026-11-12', outcome: 'onTime', localTime: '08:00' })} isWide />);
    expect(screen.getByText('8:00 am, 12 Nov')).toBeTruthy();
    expect(screen.getByText('Taken')).toBeTruthy();
  });
});
