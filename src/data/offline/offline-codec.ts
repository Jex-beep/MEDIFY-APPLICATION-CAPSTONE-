import type { AccountProfile, AccountState } from '../auth/auth-repository';
import { isUuid } from '../supabase/gateway';
import { isRow, type Row } from '../supabase/row-guards';

import type { AttentionItem, QueuedAction, QueueFile, SavedDay } from './offline-types';

/**
 * Reading the phone's own files back (it-11 D7 to D9). A file is never trusted: anything
 * malformed reads as absent (or the item is left out), and nothing here throws.
 */
function parse(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const isIso = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function queuedFrom(value: unknown, ownerId: string): QueuedAction | null {
  if (!isRow(value)) return null;
  const { requestId, doseId, action, actedAt, label, attempts, lastAttemptAt } = value;
  if (value.ownerId !== ownerId || typeof requestId !== 'string' || !isUuid(requestId)) return null;
  if (typeof doseId !== 'string' || !isUuid(doseId) || (action !== 'confirm' && action !== 'skip')) return null;
  if (!isIso(actedAt) || typeof label !== 'string') return null;
  if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) return null;
  if (lastAttemptAt !== null && !isIso(lastAttemptAt)) return null;
  return { requestId, ownerId, doseId, action, actedAt, label, attempts, lastAttemptAt };
}

function attentionFrom(value: unknown): AttentionItem | null {
  if (!isRow(value)) return null;
  const { requestId, doseId, action, actedAt, label, kind, code, detail } = value;
  if (!isText(requestId) || !isText(doseId) || (action !== 'confirm' && action !== 'skip')) return null;
  if (!isIso(actedAt) || typeof label !== 'string' || typeof code !== 'string') return null;
  if (kind !== 'refused' && kind !== 'alreadyRecorded') return null;
  if (detail !== undefined && !isIso(detail)) return null;
  return { requestId, doseId, action, actedAt, label, kind, code, ...(detail ? { detail } : {}) };
}

function list<T>(value: unknown, read: (item: unknown) => T | null): T[] {
  return Array.isArray(value) ? value.map(read).filter((item): item is T => item !== null) : [];
}

/** An account's queue; items of any other account are never read. */
export function readQueueFile(text: string | null, ownerId: string): QueueFile {
  const value = parse(text);
  if (!isRow(value) || value.ownerId !== ownerId) return { ownerId, items: [], attention: [] };
  return {
    ownerId,
    items: list(value.items, (item) => queuedFrom(item, ownerId)),
    attention: list(value.attention, attentionFrom),
  };
}

export function readSavedDay(text: string | null, ownerId: string, dayKey: string): SavedDay | null {
  const value = parse(text);
  if (!isRow(value) || value.ownerId !== ownerId || value.dayKey !== dayKey) return null;
  if (!isIso(value.savedAt) || !isRow(value.profile) || !Array.isArray(value.rows)) return null;
  return { ownerId, dayKey, savedAt: value.savedAt, profile: value.profile, rows: value.rows };
}

const STATES: readonly AccountState[] = ['active', 'deactivated', 'deletionRequested', 'adminDeactivated'];
const nullableText = (row: Row, key: string): string | null | undefined =>
  row[key] === null ? null : typeof row[key] === 'string' ? (row[key] as string) : undefined;

export function writeSavedAccount(profile: AccountProfile): string {
  return JSON.stringify({ ...profile, deletionDueAt: profile.deletionDueAt?.toISOString() ?? null });
}

export function readSavedAccount(text: string | null): AccountProfile | null {
  const value = parse(text);
  if (!isRow(value)) return null;
  const { id, displayName, state, isAdmin, deletionDueAt } = value;
  const phone = nullableText(value, 'phone');
  const email = nullableText(value, 'email');
  const timezone = nullableText(value, 'timezone');
  if (typeof id !== 'string' || !isUuid(id) || !isText(displayName) || typeof isAdmin !== 'boolean') return null;
  if (typeof state !== 'string' || !(STATES as readonly string[]).includes(state)) return null;
  if (phone === undefined || email === undefined || timezone === undefined) return null;
  if (deletionDueAt !== null && !isIso(deletionDueAt)) return null;
  return {
    id,
    displayName,
    phone,
    state: state as AccountState,
    deletionDueAt: deletionDueAt === null ? null : new Date(deletionDueAt),
    email,
    isAdmin,
    timezone,
  };
}
