import { sessionStorage } from './session-storage';

const mockStore = new Map<string, string>();
/** Called once, just before the next read of a chunk: simulates a write landing mid-read. */
let mockBeforeChunkRead: (() => void) | null = null;

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => {
    if (!key.endsWith('.n') && mockBeforeChunkRead) {
      const hook = mockBeforeChunkRead;
      mockBeforeChunkRead = null;
      hook();
    }
    return mockStore.get(key) ?? null;
  }),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

const KEY = 'sb-auth-token';
const LONG = 'x'.repeat(4000);

describe('native session storage (generations, review rounds 1-2)', () => {
  beforeEach(() => {
    mockStore.clear();
    mockBeforeChunkRead = null;
  });

  it('round-trips a long value and removes every chunk', async () => {
    await sessionStorage.setItem(KEY, LONG);
    expect(await sessionStorage.getItem(KEY)).toBe(LONG);
    await sessionStorage.removeItem(KEY);
    expect(await sessionStorage.getItem(KEY)).toBeNull();
    expect(mockStore.size).toBe(0);
  });

  it('a new value replaces the old generation, leaving no stale chunks', async () => {
    await sessionStorage.setItem(KEY, LONG);
    await sessionStorage.setItem(KEY, 'short');
    expect(await sessionStorage.getItem(KEY)).toBe('short');
    expect(mockStore.size).toBe(2); // pointer + one chunk
  });

  it('a write killed before the pointer moved leaves the old value readable', async () => {
    await sessionStorage.setItem(KEY, 'old value');
    // New generation chunks written, pointer never switched.
    mockStore.set(`${KEY}.zzz.0`, 'half-written');
    expect(await sessionStorage.getItem(KEY)).toBe('old value');
  });

  it('a read overlapping a write retries once from the new generation', async () => {
    await sessionStorage.setItem(KEY, LONG);
    // While the read is under way, a write completes and deletes the old generation.
    mockBeforeChunkRead = () => {
      const old = mockStore.get(`${KEY}.n`) ?? '';
      const [generation, count] = old.split(':');
      mockStore.set(`${KEY}.newgen.0`, 'fresh');
      mockStore.set(`${KEY}.n`, 'newgen:1');
      Array.from({ length: Number(count) }, (_, i) => mockStore.delete(`${KEY}.${generation}.${i}`));
    };
    expect(await sessionStorage.getItem(KEY)).toBe('fresh');
  });

  it('gives null for a missing or malformed pointer', async () => {
    expect(await sessionStorage.getItem(KEY)).toBeNull();
    mockStore.set(`${KEY}.n`, '3');
    expect(await sessionStorage.getItem(KEY)).toBeNull();
  });
});
