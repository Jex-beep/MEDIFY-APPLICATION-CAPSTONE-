import type { CompanionOverview, Pairing, PairingRole, PairingStatus } from '../companion-types';

import { bool, date, isRow, nullableDate, nullableStr, oneOf, str } from './row-guards';

const ROLES: readonly PairingRole[] = ['primary', 'companion', 'invitee'];
const STATUSES: readonly PairingStatus[] = ['invited', 'active', 'paused', 'declined', 'expired'];
const E164 = /^\+639\d{9}$/;

/** A my_pairings() row, or null when it fails validation (never trusted, it-4 D13). */
export function pairingFromRow(value: unknown): Pairing | null {
  if (!isRow(value)) return null;
  const id = str(value, 'id');
  const role = oneOf(value.role, ROLES);
  const status = oneOf(value.status, STATUSES);
  const counterpartName = nullableStr(value, 'counterpart_name');
  const phone = nullableStr(value, 'invited_phone');
  const invitedAt = date(value, 'invited_at');
  const respondedAt = nullableDate(value, 'responded_at');
  const pausedAt = nullableDate(value, 'paused_at');
  const activeSince = nullableDate(value, 'active_since');
  const isCounterpartActive = bool(value, 'is_counterpart_active');
  if (!id || !role || !status || counterpartName === undefined || phone === undefined || !invitedAt) {
    return null;
  }
  if (respondedAt === undefined || pausedAt === undefined || activeSince === undefined) return null;
  if (isCounterpartActive === undefined) return null;
  // A number is shown only on the primary user's own request, and only when well formed.
  const invitedPhone = role === 'primary' && phone && E164.test(phone) ? phone : null;
  return {
    id,
    role,
    status,
    counterpartName,
    invitedPhone,
    invitedAt,
    respondedAt,
    pausedAt,
    activeSince,
    isCounterpartActive,
  };
}

const isLive = (p: Pairing) => p.status === 'active' || p.status === 'paused';

/** Sorts the caller's pairings into the four groups the screens show. */
export function overviewFrom(pairings: readonly Pairing[]): CompanionOverview {
  const byNewest = [...pairings].sort((a, b) => b.invitedAt.getTime() - a.invitedAt.getTime());
  return {
    myCompanion: byNewest.find((p) => p.role === 'primary' && isLive(p)) ?? null,
    myRequest: byNewest.find((p) => p.role === 'primary' && !isLive(p)) ?? null,
    incoming: byNewest.filter((p) => p.role === 'invitee'),
    lookingOutFor: byNewest
      .filter((p) => p.role === 'companion' && isLive(p))
      .sort((a, b) => (a.counterpartName ?? '').localeCompare(b.counterpartName ?? '')),
  };
}
