import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { MissedReportCard } from './MissedReportCard';
import { fakeRecordRepo, MISSED_REPORT } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

const TITLE = 'Your weekly missed-dose report is ready';

describe('MissedReportCard (it-14, 175 right)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the heading, the live count, the week and the button', async () => {
    const repo = fakeRecordRepo({ missedReport: jest.fn(async () => ({ ...MISSED_REPORT, compiledCount: 4 })) });
    await render(<MissedReportCard repository={repo} />);
    expect(await screen.findByRole('header', { name: TITLE })).toBeTruthy();
    expect(screen.getByText("3 doses weren't confirmed in time last week.")).toBeTruthy();
    expect(screen.getByText('14 – 20 September 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'See which ones' })).toBeTruthy();
  });

  it('says one dose in the singular', async () => {
    const repo = fakeRecordRepo({ missedReport: jest.fn(async () => ({ ...MISSED_REPORT, missedCount: 1 })) });
    await render(<MissedReportCard repository={repo} />);
    expect(await screen.findByText("1 dose wasn't confirmed in time last week.")).toBeTruthy();
  });

  it('"See which ones" marks the week read, opens Missed doses on it and hides the card', async () => {
    const repo = fakeRecordRepo({ missedReport: jest.fn(async () => MISSED_REPORT) });
    await render(<MissedReportCard repository={repo} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'See which ones' }));
    expect(repo.markMissedReportRead).toHaveBeenCalledWith('2026-09-14');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/record/missed', params: { week: '2026-09-14' } });
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('a failed mark-read still opens Missed doses', async () => {
    const repo = fakeRecordRepo({
      missedReport: jest.fn(async () => MISSED_REPORT),
      markMissedReportRead: jest.fn(async () => Promise.reject(new Error('offline'))),
    });
    await render(<MissedReportCard repository={repo} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'See which ones' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/record/missed', params: { week: '2026-09-14' } });
  });

  it.each([
    ['no report', null],
    ['a read report', { ...MISSED_REPORT, readAt: new Date('2026-09-21T01:00:00Z') }],
    ['nothing still missed', { ...MISSED_REPORT, missedCount: 0 }],
  ])('shows nothing for %s', async (_, report) => {
    const missedReport = jest.fn(async () => report);
    await render(<MissedReportCard repository={fakeRecordRepo({ missedReport })} />);
    await waitFor(() => expect(missedReport).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('shows nothing when the read fails', async () => {
    const missedReport = jest.fn(async () => Promise.reject(new Error('offline')));
    await render(<MissedReportCard repository={fakeRecordRepo({ missedReport })} />);
    await waitFor(() => expect(missedReport).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(screen.queryByText(/could not reach/)).toBeNull();
  });
});
