import { SupabaseDoseRepository } from './supabase-dose-repository';
import { dbError, doseRow, DOSE_ID, fakeDoseGateway, fakeHub, iso, networkError, ok } from './test-helpers';

const DAY = new Date(2026, 8, 16, 10);

describe('SupabaseDoseRepository.getDay (plan D10)', () => {
  it('tops up once per day, then loads the profile and the day', async () => {
    const gateway = fakeDoseGateway();
    const repo = new SupabaseDoseRepository(gateway, fakeHub());
    const day = await repo.getDay(DAY);
    await repo.getDay(DAY);
    expect(gateway.topUp).toHaveBeenCalledTimes(1);
    expect(day.profile).toEqual({ id: expect.any(String), displayName: 'Rosa' });
    expect(day.doses).toHaveLength(1);
    expect(gateway.fetchDay).toHaveBeenCalledWith(new Date(2026, 8, 16).toISOString(), new Date(2026, 8, 17).toISOString());
    await repo.getDay(new Date(2026, 8, 17, 10));
    expect(gateway.topUp).toHaveBeenCalledTimes(2);
    repo.resetSession();
    await repo.getDay(new Date(2026, 8, 17, 11));
    expect(gateway.topUp).toHaveBeenCalledTimes(3);
  });

  it('still loads when the top-up fails, and retries it next time', async () => {
    const gateway = fakeDoseGateway({ topUp: jest.fn(async () => networkError) });
    const repo = new SupabaseDoseRepository(gateway, fakeHub());
    await expect(repo.getDay(DAY)).resolves.toBeDefined();
    await repo.getDay(DAY);
    expect(gateway.topUp).toHaveBeenCalledTimes(2);
  });

  it('throws when any row fails mapping, never showing a partial list', async () => {
    const gateway = fakeDoseGateway({ fetchDay: jest.fn(async () => ok([doseRow(), doseRow({ card_state: '??' })])) });
    await expect(new SupabaseDoseRepository(gateway, fakeHub()).getDay(DAY)).rejects.toThrow(
      'Something went wrong on our side. Try again in a moment.',
    );
  });

  it('throws a plain message on a failed read', async () => {
    const gateway = fakeDoseGateway({ fetchDay: jest.fn(async () => networkError) });
    await expect(new SupabaseDoseRepository(gateway, fakeHub()).getDay(DAY)).rejects.toThrow(
      'We could not reach Medify. Check your internet connection and try again.',
    );
    const noProfile = fakeDoseGateway({ fetchProfile: jest.fn(async () => ok(null)) });
    await expect(new SupabaseDoseRepository(noProfile, fakeHub()).getDay(DAY)).rejects.toThrow();
    const notList = fakeDoseGateway({ fetchDay: jest.fn(async () => ok({})) });
    await expect(new SupabaseDoseRepository(notList, fakeHub()).getDay(DAY)).rejects.toThrow();
  });

  it('subscribe delegates to the hub', () => {
    const hub = fakeHub();
    const listener = jest.fn();
    new SupabaseDoseRepository(fakeDoseGateway(), hub).subscribe(listener);
    expect(hub.listen).toHaveBeenCalledWith(listener);
  });
});

describe('SupabaseDoseRepository writes (plan D10, D12)', () => {
  it('confirm calls the RPC, re-reads the dose and emits', async () => {
    const gateway = fakeDoseGateway();
    const hub = fakeHub();
    const result = await new SupabaseDoseRepository(gateway, hub).confirm(DOSE_ID, { late: true });
    expect(gateway.confirm).toHaveBeenCalledWith(DOSE_ID, true);
    expect(result.ok && result.data.state).toBe('loggedRecently');
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('a non-uuid id is NOT_FOUND without calling the gateway', async () => {
    const gateway = fakeDoseGateway();
    const result = await new SupabaseDoseRepository(gateway, fakeHub()).confirm('med-1@2026-09-16', { late: false });
    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
    expect(gateway.confirm).not.toHaveBeenCalled();
  });

  it('maps errors and does not emit; the guard message names the medicine', async () => {
    const hub = fakeHub();
    const gateway = fakeDoseGateway({
      confirm: jest.fn(async () => dbError('MDG01', iso(7, 5), iso(9))),
      skip: jest.fn(async () => dbError('MDS01')),
      withdraw: jest.fn(async () => dbError('MDU01')),
    });
    const repo = new SupabaseDoseRepository(gateway, hub);
    const guard = await repo.confirm(DOSE_ID, { late: false });
    expect(!guard.ok && guard.error.code).toBe('GUARD_ACTIVE');
    expect(!guard.ok && guard.error.message).toMatch(/^You logged Metformin at /);
    const skip = await repo.skip(DOSE_ID);
    expect(!skip.ok && skip.error.message).toMatch(/can no longer be skipped/);
    const undo = await repo.withdraw(DOSE_ID);
    expect(!undo.ok && undo.error.code).toBe('UNDO_EXPIRED');
    const offline = await new SupabaseDoseRepository(fakeDoseGateway({ confirm: jest.fn(async () => networkError) }), hub).confirm(
      DOSE_ID,
      { late: false },
    );
    expect(!offline.ok && offline.error.message).toMatch(/cannot tell whether this was recorded/);
    expect(hub.emit).not.toHaveBeenCalled();
  });

  it('skip and withdraw succeed through their RPCs', async () => {
    const gateway = fakeDoseGateway();
    const repo = new SupabaseDoseRepository(gateway, fakeHub());
    expect((await repo.skip(DOSE_ID)).ok).toBe(true);
    expect((await repo.withdraw(DOSE_ID)).ok).toBe(true);
    expect(gateway.skip).toHaveBeenCalledWith(DOSE_ID);
    expect(gateway.withdraw).toHaveBeenCalledWith(DOSE_ID);
  });

  it('says each write was recorded when the dose cannot be read back, never "try again"', async () => {
    const hub = fakeHub();
    const cases = [
      ['confirm', 'This was recorded, but we could not refresh Today yet. It will update in a moment, so you do not need to do it again.'],
      ['skip', 'This dose was recorded as skipped, but we could not refresh Today yet. It will update in a moment, so you do not need to do it again.'],
      ['withdraw', 'This dose is no longer logged as taken, but we could not refresh Today yet. It will update in a moment.'],
    ] as const;
    for (const fetchDose of [jest.fn(async () => networkError), jest.fn(async () => ok({ card_state: '??' }))]) {
      const repo = new SupabaseDoseRepository(fakeDoseGateway({ fetchDose }), hub);
      for (const [operation, message] of cases) {
        const result =
          operation === 'confirm' ? await repo.confirm(DOSE_ID, { late: false }) : await repo[operation](DOSE_ID);
        expect(result).toEqual({ ok: false, error: { code: 'RECORDED_NOT_REFRESHED', message } });
        expect(message).not.toMatch(/could not reach|try again/i);
      }
    }
    expect(hub.emit).toHaveBeenCalledTimes(6);
  });
});

describe('SupabaseDoseRepository sync heartbeat (it-4 D9)', () => {
  it('records a sync at most once per 60 s after a successful read', async () => {
    let now = 1_000_000;
    const gateway = fakeDoseGateway();
    const repo = new SupabaseDoseRepository(gateway, fakeHub(), () => now);
    await repo.getDay(DAY);
    await repo.getDay(DAY);
    expect(gateway.recordSync).toHaveBeenCalledTimes(1);
    now += 60_000;
    await repo.getDay(DAY);
    expect(gateway.recordSync).toHaveBeenCalledTimes(2);
  });

  it('ignores a failed sync and never records one for a failed read', async () => {
    const failing = fakeDoseGateway({
      recordSync: jest.fn(async () => {
        throw new Error('offline');
      }),
    });
    await expect(new SupabaseDoseRepository(failing, fakeHub()).getDay(DAY)).resolves.toBeDefined();
    const unread = fakeDoseGateway({ fetchDay: jest.fn(async () => networkError) });
    await expect(new SupabaseDoseRepository(unread, fakeHub()).getDay(DAY)).rejects.toThrow();
    expect(unread.recordSync).not.toHaveBeenCalled();
  });
});

describe('SupabaseDoseRepository.listBetween (it-10 D1)', () => {
  const FROM = new Date(2026, 8, 15, 18);
  const TO = new Date(2026, 8, 18, 18);

  it('reads the server rows between two instants, topping up first, with no sync heartbeat', async () => {
    const gateway = fakeDoseGateway({
      fetchDay: jest.fn(async () => ok([doseRow(), doseRow({ id: DOSE_ID.replace(/1$/, '2'), scheduled_for: iso(20) })])),
    });
    const repo = new SupabaseDoseRepository(gateway, fakeHub(), () => new Date(2026, 8, 16, 18).getTime());
    const doses = await repo.listBetween(FROM, TO);
    expect(gateway.fetchDay).toHaveBeenCalledWith(FROM.toISOString(), TO.toISOString());
    expect(doses.map((d) => d.scheduledAt.toISOString())).toEqual([iso(8), iso(20)]);
    expect(gateway.topUp).toHaveBeenCalledTimes(1);
    expect(gateway.recordSync).not.toHaveBeenCalled();
    expect(gateway.fetchProfile).not.toHaveBeenCalled();
    await repo.listBetween(FROM, TO);
    expect(gateway.topUp).toHaveBeenCalledTimes(1);
  });

  it('throws on a failed read, a bad row or a non-list, never returning a partial list', async () => {
    const offline = fakeDoseGateway({ fetchDay: jest.fn(async () => networkError) });
    await expect(new SupabaseDoseRepository(offline, fakeHub()).listBetween(FROM, TO)).rejects.toThrow();
    const bad = fakeDoseGateway({ fetchDay: jest.fn(async () => ok([doseRow(), doseRow({ scheduled_for: 'soon' })])) });
    await expect(new SupabaseDoseRepository(bad, fakeHub()).listBetween(FROM, TO)).rejects.toThrow();
    const notList = fakeDoseGateway({ fetchDay: jest.fn(async () => ok(null)) });
    await expect(new SupabaseDoseRepository(notList, fakeHub()).listBetween(FROM, TO)).rejects.toThrow();
  });
});
