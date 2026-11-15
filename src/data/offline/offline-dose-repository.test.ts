import { ReadError } from '../supabase/read-error';
import { dbError, doseRow, DOSE_ID, fakeDoseGateway, fakeHub, iso, networkError, ok, OWNER_ID } from '../supabase/test-helpers';
import type { DoseGateway } from '../supabase/gateway';

import { createOfflineLayer } from './create-offline';
import { memoryTextStore } from './text-store';

const DAY = new Date(2026, 8, 16, 8, 5);

// A failed send starts the queue's backoff timer (2 to 30 s): never leave one running.
beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }));
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
const OTHER_DOSE = '0b6c3c2e-1111-4a8e-9a54-6a1f7a0e0009';

function setup(overrides: Partial<DoseGateway> = {}) {
  const clock = { now: DAY.getTime() };
  const gateway = fakeDoseGateway(overrides);
  const hub = fakeHub();
  const durable = memoryTextStore();
  const cache = memoryTextStore();
  const layer = createOfflineLayer(gateway, hub, { durable, cache }, () => clock.now);
  return { ...layer, gateway, hub, durable, cache, clock };
}

async function bound(overrides: Partial<DoseGateway> = {}) {
  const s = setup(overrides);
  await s.sync.bind(OWNER_ID);
  return s;
}

const goOffline = (gateway: jest.Mocked<DoseGateway>) => {
  gateway.fetchDay.mockResolvedValue(networkError);
  gateway.fetchProfile.mockResolvedValue(networkError);
  gateway.recordAction.mockResolvedValue(networkError);
};

describe('OfflineDoseRepository reads (NFR-13)', () => {
  it('saves each online read and shows the saved list offline, worked out at the phone clock', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    goOffline(s.gateway);
    s.clock.now = new Date(2026, 8, 16, 8, 20).getTime();
    const day = await s.doses.getDay(DAY);
    expect(day.savedAt).toEqual(DAY);
    // Saved as due at 8:05; at 8:20 the 8:15 grace has passed.
    expect(day.doses[0].state).toBe('notConfirmed');
    expect(day.doses[0].companionWillHearLate).toBeUndefined();
    expect(s.sync.snapshot()).toMatchObject({ isOffline: true, savedAt: DAY });
  });

  it('offline with nothing saved for the day still shows the error', async () => {
    const s = await bound();
    goOffline(s.gateway);
    await expect(s.doses.getDay(DAY)).rejects.toBeInstanceOf(ReadError);
    expect(s.sync.snapshot()).toMatchObject({ isOffline: true, savedAt: null });
  });

  it('never hides an error that is not a lost connection', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    s.gateway.fetchDay.mockResolvedValue(dbError('XX000'));
    await expect(s.doses.getDay(DAY)).rejects.toThrow();
  });

  it('never saves rows under an account they do not belong to', async () => {
    const s = await bound({ fetchProfile: jest.fn(async () => ok({ id: 'someone-else', display_name: 'X' })) });
    await s.doses.getDay(DAY);
    expect(s.cache.snapshot()).toEqual({});
  });

  it('without a bound account it is the plain online repository', async () => {
    const s = setup();
    await s.doses.getDay(DAY);
    await s.doses.confirm(DOSE_ID, { late: false });
    expect(s.cache.snapshot()).toEqual({});
    expect(s.gateway.confirm).toHaveBeenCalled();
    expect(s.gateway.recordAction).not.toHaveBeenCalled();
  });
});

describe('OfflineDoseRepository writes (NFR-12)', () => {
  it('online: queued, sent at once with the tap time and owner, then read back', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    const result = await s.doses.confirm(DOSE_ID, { late: false });
    expect(s.gateway.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({ doseId: DOSE_ID, action: 'confirm', ownerId: OWNER_ID, actedAt: DAY.toISOString() }),
    );
    expect(result).toMatchObject({ ok: true, data: { state: 'loggedRecently' } });
    expect(result.ok && result.data.pendingSync).toBeUndefined();
    expect(s.sync.snapshot().waiting).toEqual([]);
    expect(s.hub.emit).toHaveBeenCalled();
  });

  it('offline: shown as waiting to sync, kept, and never a second time', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    goOffline(s.gateway);
    await s.doses.getDay(DAY);
    const result = await s.doses.confirm(DOSE_ID, { late: false });
    expect(result).toMatchObject({ ok: true, data: { state: 'loggedRecently', pendingSync: { action: 'confirm', canUndo: true } } });
    // Known offline: not sent yet, so Undo can still take it back.
    expect(s.gateway.recordAction).not.toHaveBeenCalled();
    expect(await s.doses.confirm(DOSE_ID, { late: false })).toMatchObject({ ok: false, error: { code: 'ALREADY_RECORDED' } });
    expect(await s.doses.skip(DOSE_ID)).toMatchObject({ ok: false, error: { code: 'ALREADY_RECORDED' } });
    expect(s.sync.snapshot().waiting).toHaveLength(1);
    const day = await s.doses.getDay(DAY);
    expect(day.doses[0]).toMatchObject({ state: 'loggedRecently', pendingSync: { action: 'confirm' } });
  });

  it('a lost answer keeps it waiting; Undo then waits for the answer', async () => {
    const s = await bound({ recordAction: jest.fn(async () => networkError) });
    await s.doses.getDay(DAY);
    const result = await s.doses.confirm(DOSE_ID, { late: false });
    expect(result).toMatchObject({ ok: true, data: { pendingSync: { canUndo: false } } });
    expect(await s.doses.withdraw(DOSE_ID)).toMatchObject({ ok: false, error: { code: 'SYNC_PENDING' } });
    expect(s.gateway.withdraw).not.toHaveBeenCalled();
  });

  it('Undo of a never-sent confirmation takes it off the queue', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    goOffline(s.gateway);
    await s.doses.getDay(DAY);
    await s.doses.confirm(DOSE_ID, { late: false });
    expect(await s.doses.withdraw(DOSE_ID)).toMatchObject({ ok: true, data: { state: 'due' } });
    expect(s.sync.snapshot().waiting).toEqual([]);
    expect(s.gateway.withdraw).not.toHaveBeenCalled();
  });

  it('back online, the next read sends it; the heartbeat waits until nothing is queued', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    expect(s.gateway.recordSync).toHaveBeenCalledTimes(1);
    goOffline(s.gateway);
    await s.doses.getDay(DAY);
    await s.doses.confirm(DOSE_ID, { late: false });
    s.gateway.fetchDay.mockResolvedValue(ok([doseRow()]));
    s.gateway.fetchProfile.mockResolvedValue(ok({ id: OWNER_ID, display_name: 'Rosa' }));
    s.gateway.recordAction.mockResolvedValue(networkError);
    s.clock.now += 120_000;
    await s.doses.getDay(DAY);
    expect(s.gateway.recordSync).toHaveBeenCalledTimes(1);
    s.gateway.recordAction.mockResolvedValue(ok({ replayed: false }));
    await s.sync.prepareSignOut();
    expect(s.sync.snapshot().waiting).toEqual([]);
    s.clock.now += 120_000;
    await s.doses.getDay(DAY);
    expect(s.gateway.recordSync).toHaveBeenCalledTimes(2);
  });

  it('a refusal on the first send is the dialog’s answer, not a notice', async () => {
    const s = await bound({ recordAction: jest.fn(async () => dbError('MDG01', iso(7, 50))) });
    await s.doses.getDay(DAY);
    const result = await s.doses.confirm(DOSE_ID, { late: false });
    expect(result).toMatchObject({ ok: false, error: { code: 'GUARD_ACTIVE' } });
    expect(s.sync.snapshot()).toMatchObject({ waiting: [], attention: [] });
  });

  it('refuses locally what the phone already knows is wrong', async () => {
    const s = await bound({ fetchDay: jest.fn(async () => ok([doseRow({ card_state: 'notYetOpen', opens_at: iso(9), scheduled_for: iso(10), grace_deadline: iso(10, 15) })])) });
    await s.doses.getDay(DAY);
    expect(await s.doses.confirm(DOSE_ID, { late: false })).toMatchObject({ ok: false, error: { code: 'NOT_OPEN_YET' } });
    expect(s.gateway.recordAction).not.toHaveBeenCalled();
  });

  it('a skip is queued as a skip; a bad id is not found', async () => {
    const s = await bound();
    await s.doses.getDay(DAY);
    goOffline(s.gateway);
    await s.doses.getDay(DAY);
    expect(await s.doses.skip(DOSE_ID)).toMatchObject({ ok: true, data: { state: 'skipped', pendingSync: { action: 'skip' } } });
    expect(await s.doses.confirm('nope', { late: false })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('a dose missing from the saved list is still queued, and says so', async () => {
    const s = await bound({ recordAction: jest.fn(async () => networkError) });
    expect(await s.doses.confirm(OTHER_DOSE, { late: false })).toMatchObject({ ok: false, error: { code: 'SAVED_ON_PHONE' } });
    expect(s.sync.snapshot().waiting[0]).toMatchObject({ doseId: OTHER_DOSE, label: 'A dose' });
  });
});

describe('OfflineDoseRepository for reminders and reloads', () => {
  it('listBetween lays queued actions over the server rows (FR-29)', async () => {
    const s = await bound({ recordAction: jest.fn(async () => networkError) });
    await s.doses.getDay(DAY);
    await s.doses.confirm(DOSE_ID, { late: false });
    const [dose] = await s.doses.listBetween(new Date(2026, 8, 16), new Date(2026, 8, 18));
    expect(dose).toMatchObject({ state: 'loggedRecently', pendingSync: { action: 'confirm' } });
  });

  it('reloads when an action is added or leaves, not on every send attempt', async () => {
    const s = await bound({ recordAction: jest.fn(async () => networkError) });
    const listener = jest.fn();
    s.doses.subscribe(listener);
    await s.doses.getDay(DAY);
    await s.doses.confirm(DOSE_ID, { late: false });
    const calls = listener.mock.calls.length;
    expect(calls).toBe(1);
    await s.sync.prepareSignOut();
    expect(listener.mock.calls.length).toBe(calls);
  });
});
