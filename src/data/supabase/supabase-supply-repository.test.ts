import { SupabaseSupplyRepository } from './supabase-supply-repository';
import type { SupplyGateway } from './supply-gateway';
import { dbError, fakeHub, MED_ID, networkError, ok, supplyRow } from './test-helpers';

function setup(overrides: Partial<SupplyGateway> = {}) {
  const gateway: jest.Mocked<SupplyGateway> = {
    list: jest.fn(async () => ok([supplyRow({ name: 'Zinc', is_low: false }), supplyRow()])),
    item: jest.fn(async () => ok(supplyRow({ remaining_units: 60, is_low: false, days_remaining: 30 }))),
    refill: jest.fn(async () => ok({ medication_id: MED_ID })),
    setThreshold: jest.fn(async () => ok({ medication_id: MED_ID })),
    ...overrides,
  } as jest.Mocked<SupplyGateway>;
  const hub = fakeHub();
  return { gateway, hub, repo: new SupabaseSupplyRepository(gateway, hub) };
}

describe('SupabaseSupplyRepository (it-5 D9)', () => {
  it('lists sorted items: low before ok', async () => {
    const { repo } = setup();
    expect((await repo.list()).map((i) => i.name)).toEqual(['Metformin', 'Zinc']);
  });

  it('throws on any bad row (never a partial list), on a non-array and on a read error', async () => {
    await expect(setup({ list: jest.fn(async () => ok([supplyRow(), { name: 'x' }])) }).repo.list()).rejects.toThrow();
    await expect(setup({ list: jest.fn(async () => ok(null)) }).repo.list()).rejects.toThrow();
    await expect(setup({ list: jest.fn(async () => networkError) }).repo.list()).rejects.toThrow(
      'We could not reach Medify. Check your internet connection and try again.',
    );
  });

  it('an invalid id or value never reaches the gateway', async () => {
    const { gateway, repo } = setup();
    expect((await repo.recordCount('not-a-uuid', 5)).ok).toBe(false);
    expect(await repo.recordCount(MED_ID, 2.5)).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(await repo.recordCount(MED_ID, 10000)).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(await repo.setThreshold(MED_ID, 0)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', message: 'Choose when Medify should warn you.' },
    });
    expect(await repo.setThreshold('nope', 5)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(gateway.refill).not.toHaveBeenCalled();
    expect(gateway.setThreshold).not.toHaveBeenCalled();
  });

  it('a write emits the hub and returns the fresh item', async () => {
    const { gateway, hub, repo } = setup();
    const result = await repo.recordCount(MED_ID, 60);
    expect(gateway.refill).toHaveBeenCalledWith(MED_ID, 60);
    expect(hub.emit).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, data: { remaining: 60, state: 'ok' } });
    expect((await repo.setThreshold(MED_ID, 5)).ok).toBe(true);
    expect(gateway.setThreshold).toHaveBeenCalledWith(MED_ID, 5);
  });

  it('a read-back failure after a write → SAVED_NOT_REFRESHED (still emits)', async () => {
    const { hub, repo } = setup({ item: jest.fn(async () => networkError) });
    expect(await repo.recordCount(MED_ID, 60)).toMatchObject({ ok: false, error: { code: 'SAVED_NOT_REFRESHED' } });
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('network on a write → NETWORK, no emit; MDO01 → NOT_FOUND', async () => {
    const net = setup({ refill: jest.fn(async () => networkError) });
    expect(await net.repo.recordCount(MED_ID, 60)).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
    expect(net.hub.emit).not.toHaveBeenCalled();
    const missing = setup({ setThreshold: jest.fn(async () => dbError('MDO01')) });
    expect(await missing.repo.setThreshold(MED_ID, 5)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('subscribe delegates to the hub', () => {
    const { hub, repo } = setup();
    const listen = jest.spyOn(hub, 'listen');
    repo.subscribe(() => undefined)();
    expect(listen).toHaveBeenCalledTimes(1);
  });
});
