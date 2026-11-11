import { MockAdminRepository } from './mock-admin-repository';

const today = new Date(2026, 9, 11, 10, 0);
const clock = { now: () => today };
const query = { search: '', state: null, registeredFrom: null, limit: 25, offset: 0 };
const audit = { from: '2026-10-01', to: '2026-10-11', adminId: null, action: null, limit: 25, offset: 0 };

describe('MockAdminRepository (it-7 D6)', () => {
  it('lists 8 accounts newest first, with filters and paging', async () => {
    const repo = new MockAdminRepository(clock, today);
    const all = await repo.listAccounts(query);
    expect(all.total).toBe(8);
    expect(all.rows[0].displayName).toBe('Nina Bautista');
    expect((await repo.listAccounts({ ...query, search: 'ROS' })).rows.map((r) => r.displayName)).toEqual(['Rosa Dela Cruz']);
    expect((await repo.listAccounts({ ...query, state: 'deletionRequested' })).total).toBe(1);
    expect((await repo.listAccounts({ ...query, registeredFrom: '2026-10-05' })).total).toBe(1);
    const page = await repo.listAccounts({ ...query, limit: 3, offset: 6 });
    expect(page.rows).toHaveLength(2);
    await expect(repo.listAccounts({ ...query, limit: 0 })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('deactivating adds an audit row; reactivating a self-deactivated account is STATE_CHANGED', async () => {
    const repo = new MockAdminRepository(clock, today);
    const before = (await repo.auditLog(audit)).total;
    const r = await repo.setAccountState('acct-rosa', 'deactivate');
    expect(r.ok && r.data.state).toBe('adminDeactivated');
    const log = await repo.auditLog(audit);
    expect(log.total).toBe(before + 1);
    expect(log.rows[0]).toMatchObject({ action: 'deactivate', accountName: 'Rosa Dela Cruz', adminName: 'Jo Dela Cruz' });
    const self = await repo.setAccountState('acct-paolo', 'reactivate');
    expect(self.ok || self.error.code).toBe('STATE_CHANGED');
    const deletion = await repo.setAccountState('acct-lito', 'deactivate');
    expect(deletion.ok || deletion.error.code).toBe('STATE_CHANGED');
    const missing = await repo.setAccountState('nobody', 'deactivate');
    expect(missing.ok || missing.error.code).toBe('NOT_FOUND');
  });

  it('filters the audit log by period, administrator and action', async () => {
    const repo = new MockAdminRepository(clock, today);
    const log = await repo.auditLog(audit);
    expect(log.total).toBe(5);
    expect(log.admins.map((a) => a.name)).toEqual(['Jo Dela Cruz', 'Mara Torres']);
    expect((await repo.auditLog({ ...audit, action: 'reactivate' })).total).toBe(2);
    expect((await repo.auditLog({ ...audit, adminId: 'admin-mara' })).total).toBe(2);
    expect((await repo.auditLog({ ...audit, from: '2026-10-10' })).total).toBe(2);
    await expect(repo.auditLog({ ...audit, from: '2026-10-12' })).rejects.toMatchObject({ kind: 'invalid' });
  });
});
