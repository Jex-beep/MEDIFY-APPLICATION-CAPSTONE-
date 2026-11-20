// Test-only fake Record repository for the screen tests.
import type { MissedReport } from '@/data/missed-report-types';
import type { RecordRepository } from '@/data/repository';
import { CONTEXT, summary157 } from '@/domain/test-helpers';

/** Rosa's unread report for 14 to 20 September 2026 (CONTEXT's today is 21 September). */
export const MISSED_REPORT: MissedReport = {
  weekStart: '2026-09-14',
  weekEnd: '2026-09-20',
  compiledCount: 3,
  missedCount: 3,
  readAt: null,
};

export function fakeRecordRepo(overrides: Partial<RecordRepository> = {}): jest.Mocked<RecordRepository> {
  return {
    context: jest.fn(async () => CONTEXT),
    summary: jest.fn(async () => summary157()),
    history: jest.fn(async () => ({ total: 0, rows: [] })),
    trend: jest.fn(async () => []),
    missedReport: jest.fn(async () => null),
    markMissedReportRead: jest.fn(async () => undefined),
    subscribe: jest.fn(() => () => {}),
    ...overrides,
  } as jest.Mocked<RecordRepository>;
}

/** expo-router stand-in: focus effects run like ordinary effects. */
export function routerMock() {
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  };
}
