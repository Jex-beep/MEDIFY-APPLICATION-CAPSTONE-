import type {
  AccountPage,
  AccountQuery,
  AdminAccountRow,
  AdminActionKind,
  AdminResult,
  AuditPage,
  AuditQuery,
} from './admin-types';

/**
 * Administrator data (it-7 D6). Reads throw ReadError (the whole read fails on one bad row);
 * a state change returns a Result. The server re-checks that the caller is an administrator.
 */
export interface AdminRepository {
  listAccounts(query: AccountQuery): Promise<AccountPage>;
  setAccountState(accountId: string, action: AdminActionKind): Promise<AdminResult<AdminAccountRow>>;
  auditLog(query: AuditQuery): Promise<AuditPage>;
}
