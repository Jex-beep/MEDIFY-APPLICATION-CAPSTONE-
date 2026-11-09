import { MARK_READ_LIMIT, SupabaseNoticeRepository } from './supabase-notice-repository';
import { fakeCompanionGateway, fakeHub, iso, networkError, ok } from './test-helpers';

const clock = { now: () => new Date(2026, 8, 16, 21) };
const uuid = (n: number) => `0b6c3c2e-5555-4a8e-9a54-${String(n).padStart(12, '0')}`;
const row = (id: string, at: string) => ({
  id,
  kind: 'companion_left',
  pairing_id: null,
  payload: { companion_name: 'Miguel' },
  created_at: at,
  read_at: null,
});

describe('SupabaseNoticeRepository (it-4 D13)', () => {
  it('lists newest first and keeps unreadable rows', async () => {
    const gateway = fakeCompanionGateway({
      listNotices: jest.fn(async () => ok([row(uuid(1), iso(8)), row(uuid(2), iso(20)), { id: uuid(3), kind: 'new_kind', created_at: iso(12) }])),
    });
    const notices = await new SupabaseNoticeRepository(gateway, fakeHub(), clock).list();
    expect(notices.map((n) => n.id)).toEqual([uuid(2), uuid(3), uuid(1)]);
    expect(notices[1].kind).toBe('unreadable');
  });

  it('throws a plain read error', async () => {
    const gateway = fakeCompanionGateway({ listNotices: jest.fn(async () => networkError) });
    await expect(new SupabaseNoticeRepository(gateway, fakeHub(), clock).list()).rejects.toThrow(/could not reach Medify/);
    const odd = fakeCompanionGateway({ listNotices: jest.fn(async () => ok({})) });
    await expect(new SupabaseNoticeRepository(odd, fakeHub(), clock).list()).rejects.toThrow();
  });

  it('ignores an empty list and caps at 100 ids', async () => {
    const gateway = fakeCompanionGateway();
    const hub = fakeHub();
    const repo = new SupabaseNoticeRepository(gateway, hub, clock);
    await repo.markRead([]);
    await repo.markRead(['not-a-uuid']);
    expect(gateway.markNoticesRead).not.toHaveBeenCalled();
    await repo.markRead(Array.from({ length: 120 }, (_, i) => uuid(i)));
    expect(gateway.markNoticesRead.mock.calls[0][0]).toHaveLength(MARK_READ_LIMIT);
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it('subscribes through the hub', () => {
    const hub = fakeHub();
    new SupabaseNoticeRepository(fakeCompanionGateway(), hub, clock).subscribe(() => {});
    expect(hub.listen).toHaveBeenCalledTimes(1);
  });
});
