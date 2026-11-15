import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { AsNeededDay, AsNeededIntake } from '@/data/as-needed-types';
import type { AsNeededRepository } from '@/data/repository';
import { ReadError } from '@/data/supabase/read-error';
import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { NBSP } from '@/lib/format';

import { useAsNeeded } from './use-as-needed';

const at = (h: number, m = 0) => new Date(2026, 10, 13, h, m);
const HOUR_MS = 3_600_000;

const intake = (id: string, takenAt: Date): AsNeededIntake => ({
  id, medicationId: 'para', takenAt, undoUntil: new Date(takenAt.getTime() + 2 * HOUR_MS),
});

const day = (intakes: AsNeededIntake[] = [intake('i1', at(7, 40))]): AsNeededDay => ({
  recentMinutes: 60,
  medicines: [
    { medicationId: 'para', name: 'Paracetamol', dosage: '500 mg', form: 'tablet', mealRelation: 'none', lastTakenAt: intakes[0]?.takenAt ?? null, todayIntakes: intakes },
  ],
});

function setup(overrides: Partial<AsNeededRepository> = {}) {
  let listener: () => void = () => {};
  const unsubscribe = jest.fn();
  const repo: jest.Mocked<AsNeededRepository> = {
    getDay: jest.fn(async () => day()),
    record: jest.fn(async () => ({ ok: true as const, data: intake('r1', at(14, 5)) })),
    withdraw: jest.fn(async () => ({ ok: true as const, data: null })),
    subscribe: jest.fn((l: () => void) => {
      listener = l;
      return unsubscribe;
    }),
    ...overrides,
  } as jest.Mocked<AsNeededRepository>;
  let now = at(8);
  const clock = { now: () => now };
  return { repo, clock, unsubscribe, emit: () => listener(), setNow: (d: Date) => { now = d; } };
}

describe('useAsNeeded (it-9 D7)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });
  afterEach(() => {
    announce.mockRestore();
    jest.useRealTimers();
  });

  it('loads the day for the clock time', async () => {
    const { repo, clock } = setup();
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(repo.getDay).toHaveBeenCalledWith(at(8));
    expect(result.current.day?.medicines[0].name).toBe('Paracetamol');
    expect(result.current.now).toEqual(at(8));
    expect(result.current.errorMessage).toBeNull();
  });

  it('a first load that fails reports it, and retry loads', async () => {
    const { repo, clock } = setup();
    repo.getDay.mockRejectedValueOnce(new Error('offline'));
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.day).toBeNull();
    expect(result.current.errorMessage).toBe(AS_NEEDED_COPY.loadFailed);
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.errorMessage).toBeNull();
  });

  it('a failed refresh keeps the last data and never hides it silently', async () => {
    const { repo, clock, emit } = setup();
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    repo.getDay.mockRejectedValueOnce(new Error('offline'));
    await act(async () => emit());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.day?.medicines).toHaveLength(1);
    expect(result.current.errorMessage).toBe('We could not refresh your as-needed medicines. Check your connection.');
    // The next signal recovers by itself.
    await act(async () => emit());
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });

  it('marks a read that could not reach Medify as a network error, and clears it on success (it-11)', async () => {
    const { repo, clock, emit } = setup();
    repo.getDay.mockRejectedValueOnce(new ReadError('network', 'no connection'));
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.isNetworkError).toBe(true);
    repo.getDay.mockRejectedValueOnce(new ReadError('invalid', 'bad row'));
    await act(async () => emit());
    await waitFor(() => expect(result.current.isNetworkError).toBe(false));
    expect(result.current.status).toBe('error');
    await act(async () => emit());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.isNetworkError).toBe(false);
  });

  it('reloads on the repository signal, every 30 seconds, and just after an Undo ends', async () => {
    jest.useFakeTimers();
    const { repo, clock, emit, setNow, unsubscribe } = setup();
    const { result, unmount } = await renderHook(() => useAsNeeded({ repo, clock }));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.status).toBe('ready');
    expect(repo.getDay).toHaveBeenCalledTimes(1);
    await act(async () => emit());
    expect(repo.getDay).toHaveBeenCalledTimes(2);
    // Undo for the 7:40 intake ends at 9:40; the clock says 9:39:50.
    setNow(new Date(at(9, 39).getTime() + 50_000));
    await act(async () => { jest.advanceTimersByTime(30_000); await Promise.resolve(); });
    expect(repo.getDay).toHaveBeenCalledTimes(3);
    setNow(new Date(at(9, 40).getTime() + 250));
    await act(async () => { jest.advanceTimersByTime(10_250); await Promise.resolve(); });
    expect(repo.getDay).toHaveBeenCalledTimes(4);
    expect(result.current.now).toEqual(new Date(at(9, 40).getTime() + 250));
    await unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(120_000);
    expect(repo.getDay).toHaveBeenCalledTimes(4);
  });

  it('record marks the medicine pending, passes the request id, and announces the result', async () => {
    const { repo, clock } = setup();
    let finish: (value: { ok: true; data: AsNeededIntake }) => void = () => {};
    repo.record.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => { pending = result.current.record('para', 'req-1', true); });
    expect(result.current.pendingId).toBe('para');
    expect(repo.record).toHaveBeenCalledWith('para', { requestId: 'req-1', acknowledgeRecent: true });
    await act(async () => { finish({ ok: true, data: intake('req-1', at(14, 5)) }); await pending; });
    expect(result.current.pendingId).toBeNull();
    expect(announce).toHaveBeenCalledWith(`Paracetamol 500 mg recorded at 2:05${NBSP}pm.`);
  });

  it('announces "recorded, not refreshed", and nothing for a refusal', async () => {
    const { repo, clock } = setup();
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    repo.record.mockResolvedValueOnce({ ok: false, error: { code: 'RECORDED_NOT_REFRESHED', message: AS_NEEDED_COPY.recordedNotRefreshed } });
    await act(async () => { await result.current.record('para', 'req-1', false); });
    expect(announce).toHaveBeenCalledWith(AS_NEEDED_COPY.recordedNotRefreshed);
    announce.mockClear();
    repo.record.mockResolvedValueOnce({ ok: false, error: { code: 'RECENT_INTAKE', message: 'x' } });
    let outcome: Awaited<ReturnType<typeof result.current.record>> | undefined;
    await act(async () => { outcome = await result.current.record('para', 'req-1', false); });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'RECENT_INTAKE' } });
    expect(announce).not.toHaveBeenCalled();
    expect(result.current.pendingId).toBeNull();
  });

  it('withdraw marks the intake pending and announces which dose is no longer recorded', async () => {
    const { repo, clock } = setup();
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => { await result.current.withdraw('i1'); });
    expect(repo.withdraw).toHaveBeenCalledWith('i1');
    expect(announce).toHaveBeenCalledWith(`Paracetamol 500 mg at 7:40${NBSP}am is no longer recorded.`);
    expect(result.current.pendingId).toBeNull();
  });

  it('clears pending even when the repository throws', async () => {
    const { repo, clock } = setup();
    const { result } = await renderHook(() => useAsNeeded({ repo, clock }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    repo.withdraw.mockRejectedValueOnce(new Error('boom'));
    await act(async () => { await expect(result.current.withdraw('i1')).rejects.toThrow('boom'); });
    expect(result.current.pendingId).toBeNull();
  });
});
