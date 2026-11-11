import type { GatewayResult } from '../supabase/gateway';

import type { AdminAuditArgs, AdminGateway, AdminListArgs } from './admin-gateway';
import { SupabaseAdminRepository } from './supabase-admin-repository';

const ID = '11111111-2222-4333-8444-555555555555';
const row = {
  id: ID,
  display_name: 'Rosa',
  phone_masked: '0917 *** 0134',
  state: 'active',
  registered_on: '2026-08-14',
  deletion_due_on: null,
};

function fake(answer: GatewayResult) {
  const calls: { fn: string; args: unknown }[] = [];
  const gateway: AdminGateway = {
    listAccounts: async (args: AdminListArgs) => {
      calls.push({ fn: 'list', args });
      return answer;
    },
    setAccountState: async (id, action) => {
      calls.push({ fn: 'set', args: { id, action } });
      return answer;
    },
    auditLog: async (args: AdminAuditArgs) => {
      calls.push({ fn: 'audit', args });
      return answer;
    },
  };
  return { repo: new SupabaseAdminRepository(gateway), calls };
}

const listQuery = { search: '  ros ', state: 'deletionRequested' as const, registeredFrom: '2026-01-01', limit: 25, offset: 0 };
const auditQuery = { from: '2026-10-01', to: '2026-10-11', adminId: null, action: 'reactivate' as const, limit: 25, offset: 0 };

describe('SupabaseAdminRepository (it-7 D6)', () => {
  it('passes snake_case arguments with the search trimmed', async () => {
    const t = fake({ data: { total: 1, rows: [row] } });
    const page = await t.repo.listAccounts(listQuery);
    expect(page.rows[0].displayName).toBe('Rosa');
    expect(t.calls).toEqual([
      {
        fn: 'list',
        args: { p_search: 'ros', p_state: 'deletion_requested', p_registered_from: '2026-01-01', p_limit: 25, p_offset: 0 },
      },
    ]);
    await t.repo.listAccounts({ ...listQuery, search: ' ', state: null, registeredFrom: null });
    expect(t.calls[1].args).toMatchObject({ p_search: null, p_state: null, p_registered_from: null });
  });

  it('validates before any call', async () => {
    const t = fake({ data: { total: 0, rows: [] } });
    await expect(t.repo.listAccounts({ ...listQuery, limit: 0 })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.listAccounts({ ...listQuery, offset: 10001 })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.listAccounts({ ...listQuery, search: 'a'.repeat(61) })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.listAccounts({ ...listQuery, registeredFrom: 'x' })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.auditLog({ ...auditQuery, from: '2025-10-01' })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.auditLog({ ...auditQuery, from: '2026-10-12' })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(t.repo.auditLog({ ...auditQuery, adminId: 'nope' })).rejects.toMatchObject({ kind: 'invalid' });
    const bad = await t.repo.setAccountState('not-a-uuid', 'deactivate');
    expect(bad.ok || bad.error.code).toBe('NOT_FOUND');
    expect(t.calls).toEqual([]);
  });

  it('a bad row fails the whole read', async () => {
    const t = fake({ data: { total: 1, rows: [{ ...row, phone_masked: '09170000134' }] } });
    await expect(t.repo.listAccounts(listQuery)).rejects.toMatchObject({ kind: 'invalid' });
    const a = fake({ data: { total: 1, rows: [{}], admins: [] } });
    await expect(a.repo.auditLog(auditQuery)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('maps server errors', async () => {
    const forbidden = fake({ error: { kind: 'db', code: '42501', message: 'x' } });
    await expect(forbidden.repo.listAccounts(listQuery)).rejects.toMatchObject({ message: 'Only administrators can do this.' });
    const changed = fake({ error: { kind: 'db', code: 'MDA03', message: 'x' } });
    const r = await changed.repo.setAccountState(ID, 'reactivate');
    expect(r.ok || r.error.code).toBe('STATE_CHANGED');
    const range = fake({ error: { kind: 'db', code: 'MDV01', message: 'x' } });
    await expect(range.repo.auditLog(auditQuery)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('sets a state and reads the row back; passes the audit arguments', async () => {
    const t = fake({ data: { ...row, state: 'admin_deactivated' } });
    const r = await t.repo.setAccountState(ID, 'deactivate');
    expect(r.ok && r.data.state).toBe('adminDeactivated');
    expect(t.calls[0]).toEqual({ fn: 'set', args: { id: ID, action: 'deactivate' } });
    const bad = await fake({ data: { id: ID } }).repo.setAccountState(ID, 'deactivate');
    expect(bad.ok || bad.error.code).toBe('UNKNOWN');
    const a = fake({ data: { total: 0, rows: [], admins: [] } });
    await a.repo.auditLog(auditQuery);
    expect(a.calls[0].args).toEqual({
      p_from: '2026-10-01',
      p_to: '2026-10-11',
      p_admin_id: null,
      p_action: 'reactivate_account',
      p_limit: 25,
      p_offset: 0,
    });
  });
});
