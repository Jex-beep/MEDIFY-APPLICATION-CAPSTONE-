import { fireEvent, render, screen } from '@testing-library/react-native';

import { CONTEXT } from '@/domain/test-helpers';

import { RecordScreen } from './RecordScreen';
import { fakeRecordRepo, MISSED_REPORT } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

describe('RecordScreen (157, 179)', () => {
  it('shows the on-time number, the sentence and the medicine cards', async () => {
    const repo = fakeRecordRepo();
    await render(<RecordScreen repository={repo} />);
    expect(await screen.findByLabelText(/^86% taken on time./)).toBeTruthy();
    expect(screen.getByText('19 of 22 doses that were due were taken on time. 1 more was taken late.')).toBeTruthy();
    expect(screen.getByText('taken on time')).toBeTruthy();
    expect(screen.getByText('Taken: 13 doses')).toBeTruthy();
    expect(screen.getByText('Skipped on purpose: 1 dose')).toBeTruthy();
    expect(screen.getByLabelText('Metformin: 13 taken on time, 1 confirmed late, 1 not confirmed')).toBeTruthy();
    expect(screen.getByText('21 – 27 September 2026, so far')).toBeTruthy();
    expect(repo.summary).toHaveBeenCalledWith({ kind: 'self' }, '2026-09-21', '2026-09-27');
    expect(screen.getByRole('button', { name: 'Save this record' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Missed doses' })).toBeTruthy();
  });

  it('switches to this month', async () => {
    const repo = fakeRecordRepo();
    await render(<RecordScreen repository={repo} />);
    await screen.findByLabelText(/^86% taken on time/);
    await fireEvent.press(screen.getByRole('tab', { name: 'This month' }));
    expect(await screen.findByText('September 2026, so far')).toBeTruthy();
    expect(repo.summary).toHaveBeenLastCalledWith({ kind: 'self' }, '2026-09-01', '2026-09-30');
    expect(screen.getByRole('tab', { name: 'This month' }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('shows the empty state when nothing is scheduled', async () => {
    const repo = fakeRecordRepo({ context: jest.fn(async () => ({ ...CONTEXT, medicines: [], earliestDay: null })) });
    await render(<RecordScreen repository={repo} />);
    expect(await screen.findByText('Nothing to show yet')).toBeTruthy();
    expect(screen.getByText('Your record fills in as you confirm or skip your doses.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go to Today' })).toBeTruthy();
  });

  it('says when nothing was due yet, and shows read errors with Try again', async () => {
    const zero = { onTime: 0, late: 0, skipped: 0, notConfirmed: 0 };
    const repo = fakeRecordRepo({
      summary: jest.fn(async () => ({ from: '2026-09-21', to: '2026-09-27', generatedLocal: '2026-09-21T08:00', totals: zero, byMedicine: [], cells: [] })),
    });
    await render(<RecordScreen repository={repo} />);
    expect(await screen.findByText('No doses were due in this period yet.')).toBeTruthy();

    const failing = fakeRecordRepo({ context: jest.fn(async () => Promise.reject(new Error('offline'))) });
    await render(<RecordScreen repository={failing} />);
    expect(await screen.findByText('We could not reach Medify. Check your internet connection and try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows the weekly missed-dose report card at the top, and none without a report (it-14)', async () => {
    const repo = fakeRecordRepo({ missedReport: jest.fn(async () => MISSED_REPORT) });
    await render(<RecordScreen repository={repo} />);
    expect(await screen.findByRole('header', { name: 'Your weekly missed-dose report is ready' })).toBeTruthy();
    expect(screen.getByText("3 doses weren't confirmed in time last week.")).toBeTruthy();

    const none = fakeRecordRepo();
    await render(<RecordScreen repository={none} />);
    await screen.findByLabelText(/^86% taken on time/);
    expect(none.missedReport).toHaveBeenCalled();
    expect(screen.queryByText('Your weekly missed-dose report is ready')).toBeNull();
  });
});
