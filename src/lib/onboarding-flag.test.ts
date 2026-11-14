import { act, renderHook } from '@testing-library/react-native';

import {
  getSnapshot,
  loadOnboardingSeen,
  markOnboardingSeen,
  resetOnboardingFlagForTests,
  subscribe,
  useOnboardingSeen,
  type FlagStorage,
} from './onboarding-flag';

const storage = (over: Partial<FlagStorage> = {}): jest.Mocked<FlagStorage> =>
  ({ read: jest.fn(async () => false), write: jest.fn(async () => {}), ...over }) as jest.Mocked<FlagStorage>;

describe('onboarding flag (it-8 D11)', () => {
  beforeEach(resetOnboardingFlagForTests);

  it('goes from loading to unseen or seen, reading once', async () => {
    expect(getSnapshot()).toBe('loading');
    const store = storage();
    await Promise.all([loadOnboardingSeen(store), loadOnboardingSeen(store)]);
    expect(getSnapshot()).toBe('unseen');
    expect(store.read).toHaveBeenCalledTimes(1);
    resetOnboardingFlagForTests();
    await loadOnboardingSeen(storage({ read: async () => true }));
    expect(getSnapshot()).toBe('seen');
  });

  it('a read error counts as seen, so sign-in is never blocked', async () => {
    await loadOnboardingSeen(storage({ read: async () => Promise.reject(new Error('keystore')) }));
    expect(getSnapshot()).toBe('seen');
  });

  it('mark writes and tells listeners', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);
    const store = storage();
    await markOnboardingSeen(store);
    expect(store.write).toHaveBeenCalledTimes(1);
    expect(getSnapshot()).toBe('seen');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('a write error still marks seen in memory, and a late read does not undo it', async () => {
    await markOnboardingSeen(storage({ write: async () => Promise.reject(new Error('full')) }));
    expect(getSnapshot()).toBe('seen');
    await loadOnboardingSeen(storage({ read: async () => false }));
    expect(getSnapshot()).toBe('seen');
  });

  it('the hook follows the store', async () => {
    const { result } = await renderHook(() => useOnboardingSeen());
    expect(result.current).toBe('loading');
    await act(() => loadOnboardingSeen(storage()));
    expect(result.current).toBe('unseen');
  });
});
