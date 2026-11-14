import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';

import type { AsNeededGateway } from './as-needed-gateway';
import { asNeededPayload, fakeAsNeededGateway, INTAKE_ID, REQUEST_ID } from './as-needed-test-helpers';
import { ReadError } from './read-error';
import { SupabaseAsNeededRepository } from './supabase-as-needed-repository';
import { dbError, fakeHub, iso, MED_ID, networkError, ok } from './test-helpers';

const NOW = new Date(iso(14, 5));

function setup(overrides: Partial<AsNeededGateway> = {}) {
  const gateway = fakeAsNeededGateway(overrides);
  const hub = fakeHub();
  return { gateway, hub, repo: new SupabaseAsNeededRepository(gateway, hub, () => NOW.getTime()) };
}

const opts = { requestId: REQUEST_ID, acknowledgeRecent: false };

describe('SupabaseAsNeededRepository (it-9 D5)', () => {
  it('reads the local day and maps it', async () => {
    const { gateway, repo } = setup();
    const day = await repo.getDay(new Date(2026, 10, 13, 14, 5));
    expect(gateway.fetchToday).toHaveBeenCalledWith(
      new Date(2026, 10, 13).toISOString(),
      new Date(2026, 10, 14).toISOString(),
    );
    expect(day.recentMinutes).toBe(60);
    expect(day.medicines.map((m) => m.name)).toEqual(['Paracetamol']);
  });

  it('throws on a bad payload (never a partial list) and on a read error', async () => {
    const bad = setup({ fetchToday: jest.fn(async () => ok(asNeededPayload({ medicines: [{ name: 'x' }] }))) });
    await expect(bad.repo.getDay(NOW)).rejects.toMatchObject({ kind: 'invalid' });
    await expect(bad.repo.getDay(NOW)).rejects.toBeInstanceOf(ReadError);
    await expect(setup({ fetchToday: jest.fn(async () => networkError) }).repo.getDay(NOW)).rejects.toThrow(
      'We could not reach Medify. Check your internet connection and try again.',
    );
  });

  it('an id that is not a uuid never reaches the gateway', async () => {
    const { gateway, hub, repo } = setup();
    expect(await repo.record('not-a-uuid', opts)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await repo.record(MED_ID, { ...opts, requestId: 'nope' })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await repo.withdraw('nope')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(gateway.record).not.toHaveBeenCalled();
    expect(gateway.withdraw).not.toHaveBeenCalled();
    expect(hub.emit).not.toHaveBeenCalled();
  });

  it('a record emits the hub and returns the intake from the answer itself', async () => {
    const { gateway, hub, repo } = setup();
    const result = await repo.record(MED_ID, { requestId: REQUEST_ID, acknowledgeRecent: true });
    expect(gateway.record).toHaveBeenCalledWith({ medicationId: MED_ID, requestId: REQUEST_ID, acknowledgeRecent: true });
    expect(result).toEqual({
      ok: true,
      data: { id: REQUEST_ID, medicationId: MED_ID, takenAt: new Date(iso(14, 5)), undoUntil: new Date(iso(16, 5)) },
    });
    expect(hub.emit).toHaveBeenCalledTimes(1);
    expect(gateway.fetchToday).not.toHaveBeenCalled();
  });

  it('MDR02 is RECENT_INTAKE with the name (from the last read) and the server time', async () => {
    const { repo, hub } = setup({ record: jest.fn(async () => dbError('MDR02', iso(13, 53))) });
    await repo.getDay(NOW);
    const result = await repo.record(MED_ID, opts);
    expect(result).toMatchObject({ ok: false, error: { code: 'RECENT_INTAKE' } });
    expect(result.ok ? '' : result.error.message).toMatch(/^You recorded Paracetamol at 1:53.pm, 12 minutes ago\./);
    // The screen was stale: reload it.
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('names "this medicine" when the day was never read', async () => {
    const { repo } = setup({ record: jest.fn(async () => dbError('MDR01')) });
    const result = await repo.record(MED_ID, opts);
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'NOT_AS_NEEDED', message: 'This medicine now has set times, so its doses are on your schedule. Nothing was recorded.' },
    });
  });

  it('a network error is NETWORK: unknown outcome, same id is harmless, no reload claimed', async () => {
    const { repo, hub } = setup({ record: jest.fn(async () => networkError) });
    expect(await repo.record(MED_ID, opts)).toEqual({
      ok: false,
      error: { code: 'NETWORK', message: AS_NEEDED_COPY.networkRecord },
    });
    expect(AS_NEEDED_COPY.networkRecord).toMatch(/will not record it twice/);
    expect(hub.emit).not.toHaveBeenCalled();
  });

  it('a success that cannot be read is RECORDED_NOT_REFRESHED, never a retry', async () => {
    const { repo, hub } = setup({ record: jest.fn(async () => ok({ id: 'garbled' })) });
    expect(await repo.record(MED_ID, opts)).toEqual({
      ok: false,
      error: { code: 'RECORDED_NOT_REFRESHED', message: AS_NEEDED_COPY.recordedNotRefreshed },
    });
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('an Undo emits the hub', async () => {
    const { gateway, hub, repo } = setup();
    expect(await repo.withdraw(INTAKE_ID)).toEqual({ ok: true, data: null });
    expect(gateway.withdraw).toHaveBeenCalledWith(INTAKE_ID);
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('MDU01 on an intake that is still recorded says it stays recorded', async () => {
    const { repo, hub } = setup({ withdraw: jest.fn(async () => dbError('MDU01')) });
    expect(await repo.withdraw(INTAKE_ID)).toEqual({
      ok: false,
      error: { code: 'UNDO_EXPIRED', message: 'Undo is no longer available for this dose. It stays recorded.' },
    });
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('MDU01 on an intake that IS withdrawn (an earlier answer was lost) is a success', async () => {
    const { repo } = setup({
      withdraw: jest.fn(async () => dbError('MDU01')),
      fetchIntake: jest.fn(async () => ok({ id: INTAKE_ID, withdrawn_at: iso(14, 6) })),
    });
    expect(await repo.withdraw(INTAKE_ID)).toEqual({ ok: true, data: null });
  });

  it('MDU01 that cannot be checked never claims the dose stays recorded', async () => {
    const { repo } = setup({
      withdraw: jest.fn(async () => dbError('MDU01')),
      fetchIntake: jest.fn(async () => networkError),
    });
    expect(await repo.withdraw(INTAKE_ID)).toEqual({
      ok: false,
      error: { code: 'UNDO_EXPIRED', message: 'Undo is no longer available for this dose.' },
    });
  });

  it('an Undo that cannot reach the server is NETWORK with the look-again message', async () => {
    const { repo } = setup({ withdraw: jest.fn(async () => networkError) });
    expect(await repo.withdraw(INTAKE_ID)).toEqual({
      ok: false,
      error: { code: 'NETWORK', message: AS_NEEDED_COPY.networkUndo },
    });
  });

  it('subscribes through the hub', () => {
    const { repo, hub } = setup();
    const listener = jest.fn();
    repo.subscribe(listener);
    expect(hub.listen).toHaveBeenCalledWith(listener);
  });
});
