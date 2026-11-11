import { actionFor } from '@/domain/admin-format';
import { isValidDayKey } from '@/lib/dates';

import type { Clock } from '../repository';
import { ReadError } from '../supabase/read-error';

import { ADMIN_ERROR_MESSAGES } from './admin-errors';
import type { AdminRepository } from './admin-repository';
import { localStamp, MOCK_ADMINS, mockAccounts, mockAudit } from './mock-admin-fixtures';
import {
  ADMIN_MAX_LIMIT,
  ADMIN_MAX_OFFSET,
  ADMIN_MAX_SEARCH,
  type AccountPage,
  type AccountQuery,
  type AdminAccountRow,
  type AdminActionKind,
  type AdminResult,
  type AuditPage,
  type AuditQuery,
  type AuditRow,
} from './admin-types';

function checkPage(limit: number, offset: number): void {
  const isBad =
    !Number.isInteger(limit) || limit < 1 || limit > ADMIN_MAX_LIMIT ||
    !Number.isInteger(offset) || offset < 0 || offset > ADMIN_MAX_OFFSET;
  if (isBad) throw new ReadError('invalid', ADMIN_ERROR_MESSAGES.invalid);
}

/** The newest first, then by id, like the server. */
function byRegistered(a: AdminAccountRow, b: AdminAccountRow): number {
  if (a.registeredOn !== b.registeredOn) return a.registeredOn < b.registeredOn ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

/**
 * The administrator screens in mock mode (it-7 D6), playing the server: the C51 rules, an
 * audit row for every change, and the same validation as the Supabase repository.
 */
export class MockAdminRepository implements AdminRepository {
  private readonly clock: Clock;
  private accounts: AdminAccountRow[];
  private audit: AuditRow[];

  constructor(clock: Clock, today: Date = clock.now()) {
    this.clock = clock;
    this.accounts = mockAccounts(today);
    this.audit = mockAudit(today);
  }

  async listAccounts(query: AccountQuery): Promise<AccountPage> {
    checkPage(query.limit, query.offset);
    const search = query.search.trim().toLowerCase();
    if (search.length > ADMIN_MAX_SEARCH) throw new ReadError('invalid', ADMIN_ERROR_MESSAGES.invalid);
    const matches = this.accounts
      .filter((a) => search === '' || a.displayName.toLowerCase().includes(search))
      .filter((a) => query.state === null || a.state === query.state)
      .filter((a) => query.registeredFrom === null || a.registeredOn >= query.registeredFrom)
      .sort(byRegistered);
    return { total: matches.length, rows: matches.slice(query.offset, query.offset + query.limit) };
  }

  async setAccountState(accountId: string, action: AdminActionKind): Promise<AdminResult<AdminAccountRow>> {
    const account = this.accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false, error: { code: 'NOT_FOUND', message: ADMIN_ERROR_MESSAGES.notFound } };
    if (actionFor(account.state) !== action) {
      return { ok: false, error: { code: 'STATE_CHANGED', message: ADMIN_ERROR_MESSAGES.stateChanged } };
    }
    const next: AdminAccountRow = { ...account, state: action === 'deactivate' ? 'adminDeactivated' : 'active' };
    this.accounts = this.accounts.map((a) => (a.id === accountId ? next : a));
    const now = this.clock.now();
    const admin = MOCK_ADMINS[0];
    this.audit = [
      {
        id: `audit-${this.audit.length + 1}-${now.getTime()}`,
        atLocal: localStamp(now, now.getHours(), now.getMinutes()),
        adminId: admin.id,
        adminName: admin.name,
        action,
        accountName: account.displayName,
      },
      ...this.audit,
    ];
    return { ok: true, data: next };
  }

  async auditLog(query: AuditQuery): Promise<AuditPage> {
    checkPage(query.limit, query.offset);
    if (!isValidDayKey(query.from) || !isValidDayKey(query.to) || query.from > query.to) {
      throw new ReadError('invalid', ADMIN_ERROR_MESSAGES.invalidRange);
    }
    const rows = this.audit
      .filter((r) => r.atLocal.slice(0, 10) >= query.from && r.atLocal.slice(0, 10) <= query.to)
      .filter((r) => query.adminId === null || r.adminId === query.adminId)
      .filter((r) => query.action === null || r.action === query.action)
      .sort((a, b) => (a.atLocal === b.atLocal ? 0 : a.atLocal < b.atLocal ? 1 : -1));
    return {
      total: rows.length,
      rows: rows.slice(query.offset, query.offset + query.limit),
      admins: [...MOCK_ADMINS],
    };
  }
}
