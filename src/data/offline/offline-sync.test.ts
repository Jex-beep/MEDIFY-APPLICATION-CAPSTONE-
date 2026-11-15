import { doseErrorFrom } from '../supabase/rpc-errors';
import { doseRow, DOSE_ID, iso } from '../supabase/test-helpers';
import { doseViewFromRow } from '../supabase/dose-row-mapper';
import type { AccountProfile } from '../auth/auth-repository';
import type { DoseView } from '../types';

import { localRefusal } from './local-checks';
import { OfflineQueue } from './offline-queue';
import { OfflineStore } from './offline-store';
import { OfflineSync, UNSUPPORTED_OFFLINE } from './offline-sync';
import { OWNER, T0 } from './offline-test-helpers';
import { memoryTextStore } from './text-store';

const profile: AccountProfile = {
  id: OWNER, displayName: 'Rosa', phone: null, state: 'active', deletionDueAt: null, email: null, isAdmin: false, timezone: null,
};

function setup(send: jest.Mock = jest.fn(async () => null)) {
  const durable = memoryTextStore();
  const cache = memoryTextStore();
  const store = new OfflineStore(durable, cache);
  const queue = new OfflineQueue({ store, send, nowMs: () => T0, setTimer: () => undefined });
  return { sync: new OfflineSync(queue, store), queue, durable, cache, send };
}

const input = { doseId: DOSE_ID, action: 'confirm' as const, actedAt: new Date(T0), label: 'Metformin' };

describe('OfflineSync', () => {
  it('reports read state and the queue, with a stable snapshot between changes', async () => {
    const { sync, queue } = setup(jest.fn(async () => ({ kind: 'network' as const })));
    const listener = jest.fn();
    sync.subscribe(listener);
    await sync.bind(OWNER);
    const first = sync.snapshot();
    expect(sync.snapshot()).toBe(first);
    sync.setReadState(true, new Date(T0));
    sync.setReadState(true, new Date(T0));
    expect(sync.snapshot()).toMatchObject({ isSupported: true, isOffline: true, savedAt: new Date(T0) });
    await queue.enqueue(input);
    expect(sync.snapshot().waiting).toHaveLength(1);
    expect(await sync.prepareSignOut()).toBe(1);
    expect(listener).toHaveBeenCalled();
  });

  it('syncNow sends; dismiss removes a notice', async () => {
    const { sync, queue, send } = setup(jest.fn(async () => ({ kind: 'db' as const, code: 'MDG01', message: '' })));
    sync.syncNow(); // nothing bound: nothing happens
    await sync.bind(OWNER);
    await queue.enqueue(input);
    sync.syncNow();
    await new Promise((r) => setTimeout(r, 0));
    expect(send).toHaveBeenCalledTimes(1);
    const [notice] = sync.snapshot().attention;
    sync.dismiss(notice.requestId);
    expect(sync.snapshot().attention).toEqual([]);
  });

  it('leave keeps the queue file and removes the saved account; purge removes everything', async () => {
    const { sync, queue, durable } = setup(jest.fn(async () => ({ kind: 'network' as const })));
    await sync.bind(OWNER);
    await sync.saveAccount(profile);
    expect(await sync.savedAccount()).toEqual(profile);
    await queue.enqueue(input);
    await sync.leave();
    expect(Object.keys(durable.snapshot())).toEqual([`queue-${OWNER}.json`]);
    expect(sync.snapshot().waiting).toEqual([]);
    expect(await sync.prepareSignOut()).toBe(0);
    await sync.bind(OWNER);
    expect(sync.snapshot().waiting).toHaveLength(1);
    await sync.purge(OWNER);
    expect(durable.snapshot()).toEqual({});
  });

  it('the unsupported handle does nothing', async () => {
    expect(UNSUPPORTED_OFFLINE.snapshot().isSupported).toBe(false);
    expect(await UNSUPPORTED_OFFLINE.prepareSignOut()).toBe(0);
    expect(await UNSUPPORTED_OFFLINE.savedAccount()).toBeNull();
    UNSUPPORTED_OFFLINE.subscribe(() => undefined)();
    UNSUPPORTED_OFFLINE.syncNow();
    UNSUPPORTED_OFFLINE.dismiss('x');
    await UNSUPPORTED_OFFLINE.bind('x');
    await UNSUPPORTED_OFFLINE.leave();
    await UNSUPPORTED_OFFLINE.purge('x');
    await UNSUPPORTED_OFFLINE.saveAccount(profile);
  });
});

describe('localRefusal (before queueing)', () => {
  const view = (over: Record<string, unknown>) => doseViewFromRow(doseRow(over)) as DoseView;
  const NOW = new Date(iso(8, 5)).getTime();

  it.each([
    [{ card_state: 'due' }, 'confirm', false, null],
    [{ card_state: 'notYetOpen' }, 'confirm', false, 'NOT_OPEN_YET'],
    [{ card_state: 'guardBlocked', blocked_by_logged_at: iso(7, 50), blocking_guard_until: iso(9) }, 'confirm', false, 'GUARD_ACTIVE'],
    [{ card_state: 'guardBlocked' }, 'skip', false, 'GUARD_ACTIVE'],
    [{ card_state: 'loggedRecently', status: 'confirmed', confirmed_at: iso(8) }, 'confirm', false, 'ALREADY_RECORDED'],
    [{ card_state: 'confirmed', status: 'confirmed' }, 'confirm', false, 'ALREADY_RECORDED'],
    [{ card_state: 'skipped', status: 'skipped' }, 'confirm', false, 'ALREADY_RECORDED'],
    [{ card_state: 'notConfirmed' }, 'skip', true, 'ALREADY_RECORDED'],
    [{ card_state: 'notConfirmed' }, 'confirm', false, 'ALREADY_RECORDED'],
    [{ card_state: 'notConfirmed' }, 'confirm', true, null],
    [{ card_state: 'notConfirmed', late_deadline: iso(8) }, 'confirm', true, 'LATE_WINDOW_CLOSED'],
    [{ card_state: 'notConfirmed', late_opens_at: iso(9) }, 'confirm', true, 'GUARD_ACTIVE'],
  ] as const)('%o %s late=%s -> %s', (over, action, isLate, code) => {
    const refusal = localRefusal(view(over), action, isLate, NOW);
    expect(refusal?.code ?? null).toBe(code);
  });
});

describe('it-11 rpc errors', () => {
  it('maps the time and conflict refusals to plain words', () => {
    const db = (code: string) => ({ kind: 'db' as const, code, message: '' });
    expect(doseErrorFrom(db('MDT01'), 'confirm').message).toContain('clock');
    expect(doseErrorFrom(db('MDT02'), 'confirm').message).toContain('another device');
  });
});
