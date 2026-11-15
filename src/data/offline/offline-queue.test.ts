import type { DbError } from '../supabase/gateway';

import { OfflineQueue, type ActionSender } from './offline-queue';
import { OfflineStore } from './offline-store';
import { MIN, OWNER, queued, T0 } from './offline-test-helpers';
import type { QueuedAction } from './offline-types';
import { memoryTextStore } from './text-store';

const OTHER = '44444444-4444-4444-8444-444444444444';
const D1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const D2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const db = (code: string, details?: string): DbError => ({ kind: 'db', code, message: '', details });

function setup(answers: (DbError | null)[] = []) {
  const durable = memoryTextStore();
  const store = new OfflineStore(durable, memoryTextStore());
  const sent: { item: QueuedAction; stored: string | null }[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const onSaved = jest.fn();
  const send: ActionSender = async (item) => {
    sent.push({ item, stored: (await durable.read(`queue-${OWNER}.json`)) ?? null });
    return answers.length > 0 ? (answers.shift() ?? null) : null;
  };
  const queue = new OfflineQueue({
    store,
    send,
    nowMs: () => T0,
    onSaved,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => undefined,
  });
  return { queue, store, durable, sent, timers, onSaved };
}

const input = (doseId: string, minutes: number, action: 'confirm' | 'skip' = 'confirm') => ({
  doseId,
  action,
  actedAt: new Date(T0 + minutes * MIN),
  label: 'Metformin 500 mg, 8:00 am',
});

describe('OfflineQueue', () => {
  it('stores an action before it is sent, then sends it once and removes it', async () => {
    const { queue, sent, durable, onSaved } = setup();
    await queue.bind(OWNER);
    const added = await queue.enqueue(input(D1, 0));
    expect(added.ok).toBe(true);
    expect(durable.snapshot()[`queue-${OWNER}.json`]).toContain(D1);
    const results = await queue.drain();
    expect(sent).toHaveLength(1);
    // The stored copy already counted the attempt when the request left.
    expect(sent[0].stored).toContain('"attempts":1');
    expect([...results.values()][0].outcome).toBe('saved');
    expect(queue.isEmpty()).toBe(true);
    expect(durable.snapshot()).toEqual({});
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('refuses a second action for the same dose, and needs an account', async () => {
    const { queue } = setup([{ kind: 'network' }]);
    expect(await queue.enqueue(input(D1, 0))).toEqual({ ok: false, error: 'NO_ACCOUNT' });
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    expect(await queue.enqueue(input(D1, 1, 'skip'))).toEqual({ ok: false, error: 'DUPLICATE' });
  });

  it('sends the oldest first and stops at the first that must wait', async () => {
    const { queue, sent, timers } = setup([null, { kind: 'network' }]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D2, 10));
    await queue.enqueue(input(D1, 0));
    await queue.enqueue(input('aaaaaaaa-0000-4000-8000-000000000003', 20));
    await queue.drain();
    expect(sent.map((s) => s.item.doseId)).toEqual([D1, D2]);
    expect(queue.snapshot().items.map((i) => i.doseId)).toEqual([D2, 'aaaaaaaa-0000-4000-8000-000000000003']);
    expect(timers.at(-1)?.ms).toBe(2000);
  });

  it('a retry keeps the same request id (idempotent resend)', async () => {
    const { queue, sent, timers } = setup([{ kind: 'network' }, null]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.drain();
    timers.at(-1)?.fn();
    await queue.drain();
    expect(sent.map((s) => s.item.requestId)).toEqual([sent[0].item.requestId, sent[0].item.requestId]);
    expect(sent[1].item.attempts).toBe(2);
    expect(queue.isEmpty()).toBe(true);
  });

  it('pauses (keeps) on another account or an ended session', async () => {
    const { queue } = setup([db('MDO03'), { kind: 'auth' }]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.drain();
    await queue.drain();
    expect(queue.snapshot().items).toHaveLength(1);
    expect(queue.snapshot().attention).toEqual([]);
  });

  it('a refusal becomes a notice; the dialog’s own refusal is returned instead', async () => {
    const { queue } = setup([db('MDG01', '2026-11-15T00:10:00.000Z'), db('MDL01')]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.drain();
    expect(queue.snapshot().attention).toEqual([
      expect.objectContaining({ doseId: D1, kind: 'refused', code: 'MDG01', detail: '2026-11-15T00:10:00.000Z' }),
    ]);
    const added = await queue.enqueue(input(D2, 0));
    const results = await queue.drain(added.ok ? added.item.requestId : undefined);
    expect([...results.values()][0]).toMatchObject({ outcome: 'refused' });
    expect(queue.snapshot().attention).toHaveLength(1);
    expect(queue.isEmpty()).toBe(true);
  });

  it('a confirm already logged elsewhere is an information notice', async () => {
    const { queue } = setup([db('MDS02', '2026-11-15T01:10:00.000Z')]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.drain();
    expect(queue.snapshot().attention[0]).toMatchObject({ kind: 'alreadyRecorded', code: 'MDS02' });
    queue.dismiss(queue.snapshot().attention[0].requestId);
    expect(queue.snapshot().attention).toEqual([]);
  });

  it('Undo takes back only an action never sent', async () => {
    const { queue } = setup([{ kind: 'network' }]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.enqueue(input(D2, 1));
    expect(await queue.cancel(D2)).toBe('cancelled');
    await queue.drain();
    expect(await queue.cancel(D1)).toBe('sent');
    expect(await queue.cancel(D2)).toBe('none');
  });

  it('runs one send at a time when drains overlap', async () => {
    const { queue, sent } = setup();
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await Promise.all([queue.drain(), queue.drain(), queue.drain()]);
    expect(sent).toHaveLength(1);
  });

  it('loads only the bound account’s file and never sends it under another account', async () => {
    const { queue, store, sent } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(D1, 0)], attention: [] });
    await queue.bind(OTHER);
    await queue.drain();
    expect(sent).toEqual([]);
    expect(queue.snapshot().items).toEqual([]);
    await queue.bind(OWNER);
    await queue.drain();
    expect(sent.map((s) => s.item.ownerId)).toEqual([OWNER]);
  });

  it('stops a run when the account is left during a send', async () => {
    const holder: { release?: () => void } = {};
    const durable = memoryTextStore();
    const queue = new OfflineQueue({
      store: new OfflineStore(durable, memoryTextStore()),
      send: () => new Promise((resolve) => (holder.release = () => resolve(null))),
      nowMs: () => T0,
    });
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.enqueue(input(D2, 1));
    const running = queue.drain();
    await new Promise((r) => setTimeout(r, 0));
    queue.unbind();
    holder.release?.();
    await running;
    expect(queue.snapshot()).toEqual({ ownerId: null, items: [], attention: [] });
    // The file of the account that was left is untouched by the late answer.
    expect(durable.snapshot()[`queue-${OWNER}.json`]).toContain(D2);
  });

  it('prepareSignOut sends first and reports what still waits; purge removes the file', async () => {
    const { queue, durable } = setup([{ kind: 'network' }]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    expect(await queue.prepareSignOut()).toBe(1);
    await queue.purge(OWNER);
    expect(durable.snapshot()).toEqual({});
    expect(queue.ownerId).toBeNull();
  });

  it('a kick waits for a running backoff timer; the timer then sends', async () => {
    const { queue, sent, timers } = setup([{ kind: 'network' }, null]);
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    await queue.drain();
    queue.kick();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toHaveLength(1);
    timers.at(-1)?.fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toHaveLength(2);
    expect(queue.itemsSignature()).toBe('|0');
  });

  it('never vouches for sync while unbound or while the account’s file is still loading', async () => {
    const { queue, store } = setup();
    await store.saveQueue({ ownerId: OWNER, items: [queued(D1, 0)], attention: [] });
    expect(queue.canVouchForSync()).toBe(false);
    const loading = queue.bind(OWNER);
    expect(queue.isEmpty()).toBe(true);
    expect(queue.canVouchForSync()).toBe(false);
    await loading;
    expect(queue.canVouchForSync()).toBe(false);
    await queue.drain();
    expect(queue.canVouchForSync()).toBe(true);
    queue.unbind();
    expect(queue.canVouchForSync()).toBe(false);
  });

  it('caps the queue', async () => {
    const { queue } = setup(Array.from({ length: 200 }, () => ({ kind: 'network' }) as DbError));
    await queue.bind(OWNER);
    for (let i = 0; i < 100; i += 1) {
      await queue.enqueue(input(`bbbbbbbb-0000-4000-8000-${String(i).padStart(12, '0')}`, i));
    }
    expect(await queue.enqueue(input(D1, 0))).toEqual({ ok: false, error: 'FULL' });
  });

  it('a send that throws is treated as a network failure', async () => {
    const durable = memoryTextStore();
    const queue = new OfflineQueue({
      store: new OfflineStore(durable, memoryTextStore()),
      send: () => Promise.reject(new Error('boom')),
      nowMs: () => T0,
      setTimer: () => undefined,
    });
    await queue.bind(OWNER);
    await queue.enqueue(input(D1, 0));
    const results = await queue.drain();
    expect([...results.values()][0].outcome).toBe('retry');
    expect(queue.snapshot().items).toHaveLength(1);
  });
});
