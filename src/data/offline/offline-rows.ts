import type { DoseCardState } from '../types';

import { GUARD_CAP_MINUTES, type QueuedAction } from './offline-types';

/**
 * Raw v_day_doses rows, worked out on the phone (it-11 D9). The same rules as the view's
 * card_state, at the phone's `now`, from the saved times. Pure; rows are never mutated.
 */
export type RawRow = Readonly<Record<string, unknown>>;

const MINUTE_MS = 60_000;

function time(row: RawRow, key: string): number | null {
  const value = row[key];
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function iso(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

export interface BlockingGuard {
  loggedAt: number;
  until: number;
}

/** The view's card_state at `now` (it-3 D9). Null when a needed time is missing. */
export function deriveCardState(row: RawRow, now: number, guard: BlockingGuard | null): DoseCardState | null {
  const opens = time(row, 'opens_at');
  const grace = time(row, 'grace_deadline');
  const lateDeadline = time(row, 'late_deadline');
  if (opens === null || grace === null || lateDeadline === null) return null;
  const isGuarded = guard !== null && guard.until > now;
  switch (row.status) {
    case 'skipped':
      return 'skipped';
    case 'confirmed': {
      if (row.confirmed_late === true) return 'confirmedLate';
      const ownGuard = time(row, 'own_guard_until');
      return ownGuard !== null && ownGuard > now ? 'loggedRecently' : 'confirmed';
    }
    case 'missed':
      return 'notConfirmed';
    case 'pending':
      break;
    default:
      return null;
  }
  if (time(row, 'withdrawn_at') !== null) {
    if (now >= lateDeadline) return 'notConfirmed';
    return isGuarded ? 'guardBlocked' : 'due';
  }
  if (now >= grace) return 'notConfirmed';
  if (now < opens) return 'notYetOpen';
  return isGuarded ? 'guardBlocked' : 'due';
}

/** The server's guard length for a dose: half the gap to the next one, capped (FR-20). */
export function guardIntervalMs(row: RawRow, rows: readonly RawRow[]): number {
  const cap = GUARD_CAP_MINUTES * MINUTE_MS;
  const at = time(row, 'scheduled_for');
  if (at === null) return cap;
  const later = rows
    .filter((r) => r.medication_id === row.medication_id)
    .map((r) => time(r, 'scheduled_for'))
    .filter((t): t is number => t !== null && t > at);
  return later.length === 0 ? cap : Math.min(cap, (Math.min(...later) - at) / 2);
}

/** A queued action laid over its row. A row the server already resolved is left as it is. */
function overlay(row: RawRow, item: QueuedAction, rows: readonly RawRow[]): RawRow {
  if (row.status !== 'pending' && row.status !== 'missed') return row;
  const at = Date.parse(item.actedAt);
  if (item.action === 'skip') {
    return { ...row, status: 'skipped', skipped_at: item.actedAt, confirmed_at: null };
  }
  const grace = time(row, 'grace_deadline');
  const isLate = time(row, 'withdrawn_at') === null && grace !== null && at >= grace;
  return {
    ...row,
    status: 'confirmed',
    confirmed_at: item.actedAt,
    skipped_at: null,
    confirmed_late: isLate,
    own_guard_until: iso(at + guardIntervalMs(row, rows)),
  };
}

/** The view's rule: the same medicine's LATEST confirmation on another dose, while it runs. */
function blockingGuard(row: RawRow, rows: readonly RawRow[], now: number): BlockingGuard | null {
  const candidates: BlockingGuard[] = rows
    .filter((r) => r !== row && r.medication_id === row.medication_id && r.status === 'confirmed')
    .map((r) => ({ loggedAt: time(r, 'confirmed_at'), until: time(r, 'own_guard_until') }))
    .filter((g): g is BlockingGuard => g.loggedAt !== null && g.until !== null);
  // The server's answer at the last read covers confirmations not on this day's list.
  const savedAt = time(row, 'blocked_by_logged_at');
  const savedUntil = time(row, 'blocking_guard_until');
  if (savedAt !== null && savedUntil !== null) candidates.push({ loggedAt: savedAt, until: savedUntil });
  const latest = candidates.reduce<BlockingGuard | null>(
    (best, g) => (best === null || g.loggedAt > best.loggedAt ? g : best),
    null,
  );
  return latest !== null && latest.until > now ? latest : null;
}

function derived(row: RawRow, rows: readonly RawRow[], now: number): RawRow {
  const guard = blockingGuard(row, rows, now);
  const state = deriveCardState(row, now, guard);
  return {
    ...row,
    card_state: state,
    blocked_by_logged_at: iso(guard?.loggedAt ?? null),
    blocking_guard_until: iso(guard?.until ?? null),
    late_opens_at: state === 'notConfirmed' ? iso(guard?.until ?? null) : null,
    // Never claimed by the phone: only the server knows who would be told (it-4 D12).
    companion_will_hear_late: false,
  };
}

export interface OverlayOptions {
  /** Offline: every row is worked out on the phone. Online: only medicines with queued actions. */
  deriveAll: boolean;
}

/**
 * The rows with this account's queued actions laid over them, and the card states worked out
 * at `now` wherever the server's answer can no longer be used as it is.
 */
export function applyQueue(
  rows: readonly RawRow[],
  queue: readonly QueuedAction[],
  now: number,
  options: OverlayOptions,
): RawRow[] {
  const byDose = new Map(queue.map((item) => [item.doseId, item]));
  const laid = rows.map((row) => {
    const item = typeof row.id === 'string' ? byDose.get(row.id) : undefined;
    return item ? overlay(row, item, rows) : row;
  });
  const touched = new Set(
    laid.filter((row, i) => row !== rows[i]).map((row) => row.medication_id),
  );
  return laid.map((row) =>
    options.deriveAll || touched.has(row.medication_id) ? derived(row, laid, now) : row,
  );
}
