import { isAuditStamp } from '@/domain/admin-format';
import { isValidDayKey } from '@/lib/dates';

import { isRow, nullableStr, str, type Row } from '../supabase/row-guards';

import type {
  AccountPage,
  AdminAccountRow,
  AdminAccountState,
  AdminActionKind,
  AdminOption,
  AuditPage,
  AuditRow,
} from './admin-types';

/**
 * Admin rows from the server, never trusted (it-7 D6). Each mapper returns null when anything
 * is off; the repository then fails the whole read, as in it-6.
 */

const STATES: Readonly<Record<string, AdminAccountState>> = {
  active: 'active',
  deactivated: 'deactivated',
  admin_deactivated: 'adminDeactivated',
  deletion_requested: 'deletionRequested',
};

const ACTIONS: Readonly<Record<string, AdminActionKind>> = {
  deactivate_account: 'deactivate',
  reactivate_account: 'reactivate',
};

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Every item mapped, or null when one fails. */
function all<T>(value: unknown, map: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const out = value.map(map);
  return out.every((item): item is T => item !== null) ? out : null;
}

function nullableDay(row: Row, key: string): string | null | undefined {
  const value = row[key];
  if (value === null || value === undefined) return null;
  return isValidDayKey(value) ? value : undefined;
}

export function accountRowFrom(value: unknown): AdminAccountRow | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const displayName = str(value, 'display_name');
  const phoneMasked = nullableStr(value, 'phone_masked');
  const state = typeof value.state === 'string' ? STATES[value.state] : undefined;
  const registeredOn = value.registered_on;
  const deletionDueOn = nullableDay(value, 'deletion_due_on');
  if (!id || !displayName || phoneMasked === undefined || !state || deletionDueOn === undefined) return null;
  if (!isValidDayKey(registeredOn)) return null;
  // Only a masked number may ever reach the screen.
  if (phoneMasked !== null && !/^0\d{3} \*\*\* \d{4}$/.test(phoneMasked)) return null;
  return { id, displayName, phoneMasked, state, registeredOn, deletionDueOn };
}

export function accountPageFrom(value: unknown): AccountPage | null {
  if (!isRow(value)) return null;
  const total = count(value.total);
  const rows = all(value.rows, accountRowFrom);
  return total === null || !rows ? null : { total, rows };
}

function auditRowFrom(value: unknown): AuditRow | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const adminId = str(value, 'admin_id');
  const adminName = nullableStr(value, 'admin_name');
  const accountName = nullableStr(value, 'account_name');
  const action = typeof value.action === 'string' ? ACTIONS[value.action] : undefined;
  const atLocal = value.at_local;
  if (!id || !adminId || adminName === undefined || accountName === undefined || !action) return null;
  if (!isAuditStamp(atLocal)) return null;
  return { id, atLocal, adminId, adminName, action, accountName };
}

function adminOptionFrom(value: unknown): AdminOption | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const name = str(value, 'name');
  return id && name ? { id, name } : null;
}

export function auditPageFrom(value: unknown): AuditPage | null {
  if (!isRow(value)) return null;
  const total = count(value.total);
  const rows = all(value.rows, auditRowFrom);
  const admins = all(value.admins, adminOptionFrom);
  return total === null || !rows || !admins ? null : { total, rows, admins };
}
