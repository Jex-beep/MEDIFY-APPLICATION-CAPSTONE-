import type { Pairing } from '../companion-types';

import { SupabaseCompanionRepository } from './supabase-companion-repository';
import { dbError, fakeCompanionGateway, fakeHub, networkError, ok, PAIRING_ID, pairingRow } from './test-helpers';

const pairing = (role: Pairing['role']): Pairing => ({
  id: PAIRING_ID,
  role,
  status: 'active',
  counterpartName: 'Elena',
  invitedPhone: null,
  invitedAt: new Date(),
  respondedAt: null,
  pausedAt: null,
  activeSince: null,
  isCounterpartActive: true,
});

function setup(overrides: Parameters<typeof fakeCompanionGateway>[0] = {}) {
  const gateway = fakeCompanionGateway(overrides);
  const hub = fakeHub();
  return { gateway, hub, repo: new SupabaseCompanionRepository(gateway, hub) };
}

describe('SupabaseCompanionRepository (it-4 D13)', () => {
  it('validates the number before any call', async () => {
    const { gateway, repo } = setup();
    expect(await repo.invite('')).toEqual({ ok: false, error: { code: 'INVALID_PHONE', message: 'Enter their mobile number.' } });
    expect((await repo.invite('0917 555')).ok).toBe(false);
    expect(gateway.invite).not.toHaveBeenCalled();
  });

  it('sends the E.164 number and emits after a request', async () => {
    const { gateway, hub, repo } = setup();
    expect(await repo.invite('0917 000 0011')).toEqual({ ok: true, data: { invitedPhone: '+639170000011' } });
    expect(gateway.invite).toHaveBeenCalledWith('+639170000011');
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('names the companion from the last overview for MDP05, and maps network on a write', async () => {
    const { repo } = setup({
      myPairings: jest.fn(async () => ok([pairingRow({ role: 'primary', counterpart_name: 'Miguel' })])),
      invite: jest.fn(async () => dbError('MDP05')),
    });
    await repo.overview();
    const result = await repo.invite('09170000002');
    expect(!result.ok && result.error.message).toBe('Miguel is already your companion.');
    const offline = setup({ setStatus: jest.fn(async () => networkError) });
    const paused = await offline.repo.pause(PAIRING_ID);
    expect(!paused.ok && paused.error.code).toBe('NETWORK');
    expect(offline.hub.emit).not.toHaveBeenCalled();
  });

  it('refuses a non-uuid id without a call', async () => {
    const { gateway, repo } = setup();
    expect((await repo.respond('nope', true)).ok).toBe(false);
    expect((await repo.pause('nope')).ok).toBe(false);
    expect((await repo.viewPerson('../x', new Date())).ok).toBe(false);
    expect(gateway.accept).not.toHaveBeenCalled();
    expect(gateway.setStatus).not.toHaveBeenCalled();
    expect(gateway.medicines).not.toHaveBeenCalled();
  });

  it('accepts, declines, pauses and resumes through the right calls', async () => {
    const { gateway, hub, repo } = setup();
    await repo.respond(PAIRING_ID, true);
    await repo.respond(PAIRING_ID, false);
    await repo.pause(PAIRING_ID);
    await repo.resume(PAIRING_ID);
    expect(gateway.accept).toHaveBeenCalledWith(PAIRING_ID);
    expect(gateway.decline).toHaveBeenCalledWith(PAIRING_ID);
    expect(gateway.setStatus.mock.calls).toEqual([[PAIRING_ID, 'paused'], [PAIRING_ID, 'active']]);
    expect(hub.emit).toHaveBeenCalledTimes(4);
  });

  it('ends as the primary user with revoked, and as a companion with leave', async () => {
    const { gateway, repo } = setup();
    await repo.end(pairing('primary'));
    expect(gateway.setStatus).toHaveBeenCalledWith(PAIRING_ID, 'revoked');
    await repo.end(pairing('companion'));
    expect(gateway.leave).toHaveBeenCalledWith(PAIRING_ID);
    expect((await repo.end(pairing('invitee'))).ok).toBe(false);
  });

  it('views a person over the device day and maps access loss to NOT_FOUND', async () => {
    const { gateway, repo } = setup();
    const day = new Date(2026, 8, 16, 15);
    const result = await repo.viewPerson(PAIRING_ID, day);
    expect(gateway.day).toHaveBeenCalledWith(PAIRING_ID, new Date(2026, 8, 16).toISOString(), new Date(2026, 8, 17).toISOString());
    expect(result.ok && result.data.name).toBe('Elena');
    expect(result.ok && result.data.doses).toHaveLength(1);

    const lost = setup({ day: jest.fn(async () => dbError('MDP01')) });
    const view = await lost.repo.viewPerson(PAIRING_ID, day);
    expect(!view.ok && view.error.code).toBe('NOT_FOUND');
    const gone = setup({ myPairings: jest.fn(async () => ok([])) });
    expect((await gone.repo.viewPerson(PAIRING_ID, day)).ok).toBe(false);
  });

  it('throws a read error for the overview, and never a partial list', async () => {
    await expect(setup({ myPairings: jest.fn(async () => networkError) }).repo.overview()).rejects.toThrow(
      'We could not reach Medify. Check your internet connection and try again.',
    );
    await expect(
      setup({ myPairings: jest.fn(async () => ok([pairingRow(), pairingRow({ role: 'x' })])) }).repo.overview(),
    ).rejects.toThrow();
  });

  it('subscribes through the hub', () => {
    const { hub, repo } = setup();
    repo.subscribe(() => {});
    expect(hub.listen).toHaveBeenCalledTimes(1);
  });
});
