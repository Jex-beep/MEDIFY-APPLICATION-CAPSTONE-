import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { fakeRecordRepo, MISSED_REPORT } from './test-repo';
import { missedWeekHref, useMissedReport, visibleReport } from './use-missed-report';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

describe('visibleReport (it-14 C94, C96)', () => {
  it('shows an unread report with something still missed, and nothing else', () => {
    expect(visibleReport(MISSED_REPORT)).toBe(MISSED_REPORT);
    expect(visibleReport(null)).toBeNull();
    expect(visibleReport({ ...MISSED_REPORT, readAt: new Date() })).toBeNull();
    expect(visibleReport({ ...MISSED_REPORT, missedCount: 0 })).toBeNull();
  });

  it('links to Missed doses on the week', () => {
    expect(missedWeekHref('2026-09-14')).toEqual({ pathname: '/record/missed', params: { week: '2026-09-14' } });
  });
});

describe('useMissedReport', () => {
  beforeEach(() => jest.clearAllMocks());

  it('reads the report again on every dose change (the count is live)', async () => {
    let listener: () => void = () => {};
    const missedReport = jest
      .fn()
      .mockResolvedValueOnce(MISSED_REPORT)
      .mockResolvedValueOnce({ ...MISSED_REPORT, missedCount: 0 });
    const repo = fakeRecordRepo({
      missedReport,
      subscribe: jest.fn((l: () => void) => {
        listener = l;
        return () => {};
      }),
    });
    const { result } = await renderHook(() => useMissedReport(repo));
    await waitFor(() => expect(result.current.report).toEqual(MISSED_REPORT));
    await act(async () => listener());
    await waitFor(() => expect(result.current.report).toBeNull());
  });

  it('open does nothing without a report', async () => {
    const repo = fakeRecordRepo();
    const { result } = await renderHook(() => useMissedReport(repo));
    await waitFor(() => expect(repo.missedReport).toHaveBeenCalled());
    await act(async () => result.current.open());
    expect(repo.markMissedReportRead).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});
