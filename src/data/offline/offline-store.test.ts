import type { AccountProfile } from '../auth/auth-repository';

import { readQueueFile, readSavedAccount } from './offline-codec';
import { OfflineStore } from './offline-store';
import { OWNER, queued, T0 } from './offline-test-helpers';
import { isSafeName, memoryTextStore } from './text-store';

const OTHER = '44444444-4444-4444-8444-444444444444';
const DOSE = 'aaaaaaaa-0000-4000-8000-000000000001';
const DAY_MS = 86_400_000;

const profile: AccountProfile = {
  id: OWNER,
  displayName: 'Rosa',
  phone: '+639170000001',
  state: 'deletionRequested',
  deletionDueAt: new Date(T0 + DAY_MS),
  email: null,
  isAdmin: false,
  timezone: 'Asia/Manila',
};

function setup() {
  const durable = memoryTextStore();
  const cache = memoryTextStore();
  return { durable, cache, store: new OfflineStore(durable, cache) };
}

const day = (ownerId: string) => ({ ownerId, dayKey: '2026-11-15', savedAt: new Date(T0).toISOString(), profile: { id: ownerId }, rows: [] });

describe('OfflineStore', () => {
  it('keeps each account in its own files and never reads another account’s', async () => {
    const { store } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(DOSE, 0)], attention: [] });
    await store.saveDay(day(OWNER));
    expect((await store.loadQueue(OWNER)).items).toHaveLength(1);
    expect((await store.loadQueue(OTHER)).items).toEqual([]);
    expect(await store.loadDay(OTHER, '2026-11-15')).toBeNull();
    expect(await store.loadDay(OWNER, '2026-11-16')).toBeNull();
    expect(await store.loadDay(OWNER, '2026-11-15')).toMatchObject({ ownerId: OWNER });
  });

  it('an empty queue removes its file', async () => {
    const { store, durable } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(DOSE, 0)], attention: [] });
    await store.saveQueue({ ownerId: OWNER, items: [], attention: [] });
    expect(durable.snapshot()).toEqual({});
  });

  it('saves and reads the signed-in account, with its dates', async () => {
    const { store } = setup();
    await store.saveAccount(profile);
    expect(await store.loadAccount()).toEqual(profile);
  });

  it('leaving deletes the saved list and account but keeps the queue', async () => {
    const { store, durable, cache } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(DOSE, 0)], attention: [] });
    await store.saveAccount(profile);
    await store.saveDay(day(OWNER));
    await store.leave(OWNER);
    expect(Object.keys(durable.snapshot())).toEqual([`queue-${OWNER}.json`]);
    expect(cache.snapshot()).toEqual({});
  });

  it('a deletion request purges everything of the account', async () => {
    const { store, durable } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(DOSE, 0)], attention: [] });
    await store.saveAccount(profile);
    await store.purge(OWNER);
    expect(durable.snapshot()).toEqual({});
  });

  it('binding an account deletes other accounts’ saved lists and their stale queues only', async () => {
    const { store, durable, cache } = setup();
    await store.saveDay(day(OTHER));
    await store.saveDay(day(OWNER));
    await store.saveQueue({ ownerId: OTHER, items: [{ ...queued(DOSE, 0), ownerId: OTHER }], attention: [] });
    await store.pruneOthers(OWNER, T0 + 7 * DAY_MS);
    expect(Object.keys(cache.snapshot())).toEqual([`day-${OWNER}.json`]);
    expect(Object.keys(durable.snapshot())).toEqual([`queue-${OTHER}.json`]);
    await store.pruneOthers(OWNER, T0 + 9 * DAY_MS);
    expect(durable.snapshot()).toEqual({});
  });

  it('reads that fail are treated as nothing saved', async () => {
    const broken = { ...memoryTextStore(), read: () => Promise.reject(new Error('disk')) };
    const store = new OfflineStore(broken, broken);
    expect(await store.loadAccount()).toBeNull();
    expect((await store.loadQueue(OWNER)).items).toEqual([]);
  });
});

describe('offline-codec', () => {
  it('drops malformed files and items, never throws', () => {
    expect(readQueueFile('{not json', OWNER).items).toEqual([]);
    expect(readQueueFile(JSON.stringify({ ownerId: OTHER, items: [queued(DOSE, 0)] }), OWNER).items).toEqual([]);
    const good = queued(DOSE, 0);
    const text = JSON.stringify({
      ownerId: OWNER,
      items: [good, { ...good, ownerId: OTHER }, { ...good, doseId: 'x' }, { ...good, attempts: -1 }, { ...good, action: 'take' }],
      attention: [{ requestId: 'r', doseId: 'd', action: 'confirm', actedAt: good.actedAt, label: '', kind: 'refused', code: 'MDG01' }, { kind: 'odd' }],
    });
    const file = readQueueFile(text, OWNER);
    expect(file.items).toEqual([good]);
    expect(file.attention).toHaveLength(1);
  });

  it('rejects a saved account with a bad id or state', () => {
    expect(readSavedAccount(JSON.stringify({ ...profile, id: 'x', deletionDueAt: null }))).toBeNull();
    expect(readSavedAccount(JSON.stringify({ ...profile, state: 'odd', deletionDueAt: null }))).toBeNull();
    expect(readSavedAccount(null)).toBeNull();
  });

  it('only accepts plain file names', () => {
    expect(isSafeName(`queue-${OWNER}.json`)).toBe(true);
    expect(isSafeName('../x')).toBe(false);
    expect(isSafeName('a/b')).toBe(false);
  });
});
