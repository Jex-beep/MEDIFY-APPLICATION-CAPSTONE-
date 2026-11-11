import { isValidDayKey } from '@/lib/dates';

import { isGatewayError, isUuid } from '../supabase/gateway';
import { ReadError } from '../supabase/read-error';

import { ADMIN_ERROR_MESSAGES, adminReadError, adminWriteError } from './admin-errors';
import type { AdminAuditArgs, AdminGateway, AdminListArgs } from './admin-gateway';
import type { AdminRepository } from './admin-repository';
import { accountPageFrom, accountRowFrom, auditPageFrom } from './admin-row-mapper';
import {
  ADMIN_MAX_LIMIT,
  ADMIN_MAX_OFFSET,
  ADMIN_MAX_SEARCH,
  type AccountPage,
  type AccountQuery,
  type AdminAccountRow,
  type AdminAccountState,
  type AdminActionKind,
  type AdminResult,
  type AuditPage,
  type AuditQuery,
} from './admin-types';

const STATE_ARGS: Readonly<Record<AdminAccountState, NonNullable<AdminListArgs['p_state']>>> = {
  active: 'active',
  deactivated: 'deactivated',
  adminDeactivated: 'admin_deactivated',
  deletionRequested: 'deletion_requested',
};

const ACTION_ARGS: Readonly<Record<AdminActionKind, NonNullable<AdminAuditArgs['p_action']>>> = {
  deactivate: 'deactivate_account',
  reactivate: 'reactivate_account',
};

const DAY_MS = 86_400_000;
const MAX_SPAN_DAYS = 366;

const invalid = (message: string = ADMIN_ERROR_MESSAGES.invalid) => new ReadError('invalid', message);

function checkPage(limit: number, offset: number): void {
  const isBad =
    !Number.isInteger(limit) || limit < 1 || limit > ADMIN_MAX_LIMIT ||
    !Number.isInteger(offset) || offset < 0 || offset > ADMIN_MAX_OFFSET;
  if (isBad) throw invalid();
}

function spanDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
}

/**
 * Administrator screens on Supabase (it-7 D6). Every argument is checked before the call (a bad
 * one never reaches the server) and every row after it (one bad row fails the whole read).
 */
export class SupabaseAdminRepository implements AdminRepository {
  private readonly gateway: AdminGateway;

  constructor(gateway: AdminGateway) {
    this.gateway = gateway;
  }

  async listAccounts(query: AccountQuery): Promise<AccountPage> {
    const search = query.search.trim();
    checkPage(query.limit, query.offset);
    if (search.length > ADMIN_MAX_SEARCH) throw invalid();
    if (query.registeredFrom !== null && !isValidDayKey(query.registeredFrom)) throw invalid();
    const result = await this.gateway.listAccounts({
      p_search: search === '' ? null : search,
      p_state: query.state ? STATE_ARGS[query.state] : null,
      p_registered_from: query.registeredFrom,
      p_limit: query.limit,
      p_offset: query.offset,
    });
    if (isGatewayError(result)) throw adminReadError(result.error);
    const page = accountPageFrom(result.data);
    if (!page) throw new ReadError('invalid', ADMIN_ERROR_MESSAGES.unknown);
    return page;
  }

  async setAccountState(accountId: string, action: AdminActionKind): Promise<AdminResult<AdminAccountRow>> {
    if (!isUuid(accountId) || (action !== 'deactivate' && action !== 'reactivate')) {
      return { ok: false, error: { code: 'NOT_FOUND', message: ADMIN_ERROR_MESSAGES.notFound } };
    }
    const result = await this.gateway.setAccountState(accountId, action);
    if (isGatewayError(result)) return { ok: false, error: adminWriteError(result.error) };
    const row = accountRowFrom(result.data);
    return row
      ? { ok: true, data: row }
      : { ok: false, error: { code: 'UNKNOWN', message: ADMIN_ERROR_MESSAGES.unknown } };
  }

  async auditLog(query: AuditQuery): Promise<AuditPage> {
    checkPage(query.limit, query.offset);
    const days = isValidDayKey(query.from) && isValidDayKey(query.to) ? spanDays(query.from, query.to) : Number.NaN;
    if (!(days >= 1 && days <= MAX_SPAN_DAYS)) throw invalid(ADMIN_ERROR_MESSAGES.invalidRange);
    if (query.adminId !== null && !isUuid(query.adminId)) throw invalid();
    const result = await this.gateway.auditLog({
      p_from: query.from,
      p_to: query.to,
      p_admin_id: query.adminId,
      p_action: query.action ? ACTION_ARGS[query.action] : null,
      p_limit: query.limit,
      p_offset: query.offset,
    });
    if (isGatewayError(result)) throw adminReadError(result.error, ADMIN_ERROR_MESSAGES.invalidRange);
    const page = auditPageFrom(result.data);
    if (!page) throw new ReadError('invalid', ADMIN_ERROR_MESSAGES.unknown);
    return page;
  }
}
