import type { AdminAccountState, AdminActionKind } from '@/domain/admin-format';

import type { DayKey, Result } from '../types';

export type { AdminAccountState, AdminActionKind };

/**
 * Administrator data (it-7 D6). Only what 166 / 167 show: a name, a masked number, the state
 * and dates. Never a full number, an email or any health data (NFR-17).
 */
export interface AdminAccountRow {
  id: string;
  displayName: string;
  /** "0917 *** 0134", or null when the account has no number. */
  phoneMasked: string | null;
  state: AdminAccountState;
  /** The admin's local day. */
  registeredOn: DayKey;
  deletionDueOn: DayKey | null;
}

export interface AccountQuery {
  search: string;
  state: AdminAccountState | null;
  registeredFrom: DayKey | null;
  limit: number;
  offset: number;
}

export interface AccountPage {
  total: number;
  rows: AdminAccountRow[];
}

export interface AuditQuery {
  from: DayKey;
  to: DayKey;
  adminId: string | null;
  action: AdminActionKind | null;
  limit: number;
  offset: number;
}

export interface AuditRow {
  id: string;
  /** "2026-10-11T09:42" in the admin's timezone. */
  atLocal: string;
  adminId: string;
  /** Null once the administrator's account no longer exists. */
  adminName: string | null;
  action: AdminActionKind;
  /** Null once the account has been erased: shown as "Deleted account". */
  accountName: string | null;
}

export interface AdminOption {
  id: string;
  name: string;
}

export interface AuditPage {
  total: number;
  rows: AuditRow[];
  admins: AdminOption[];
}

export type AdminErrorCode =
  | 'FORBIDDEN'
  | 'STATE_CHANGED'
  | 'NOT_ALLOWED'
  | 'NOT_FOUND'
  | 'INVALID'
  | 'SIGNED_OUT'
  | 'NETWORK'
  | 'UNKNOWN';

export type AdminResult<T> = Result<T, AdminErrorCode>;

export const ADMIN_PAGE_SIZE = 25;
export const ADMIN_MAX_LIMIT = 100;
export const ADMIN_MAX_OFFSET = 10000;
export const ADMIN_MAX_SEARCH = 60;
