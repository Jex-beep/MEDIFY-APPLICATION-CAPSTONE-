// Test-only fake Record repository for the screen tests.
import type { RecordRepository } from '@/data/repository';
import { CONTEXT, summary157 } from '@/domain/test-helpers';

export function fakeRecordRepo(overrides: Partial<RecordRepository> = {}): jest.Mocked<RecordRepository> {
  return {
    context: jest.fn(async () => CONTEXT),
    summary: jest.fn(async () => summary157()),
    history: jest.fn(async () => ({ total: 0, rows: [] })),
    trend: jest.fn(async () => []),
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
