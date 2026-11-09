import type { GatewayResult } from './gateway';

/**
 * The port between the companion and notice repositories and supabase-js (it-4 D13). Plain
 * JSON or an error, so the repositories are unit-tested against fakes.
 */
export interface CompanionGateway {
  /** my_pairings(): every row the caller may know about. */
  myPairings(): Promise<GatewayResult>;
  /** invite_companion: { id, invited_phone, invited_at }. */
  invite(phone: string): Promise<GatewayResult>;
  accept(id: string): Promise<GatewayResult>;
  decline(id: string): Promise<GatewayResult>;
  setStatus(id: string, status: 'active' | 'paused' | 'revoked'): Promise<GatewayResult>;
  leave(id: string): Promise<GatewayResult>;
  /** companion_medicines: an array. */
  medicines(pairingId: string): Promise<GatewayResult>;
  /** companion_day_doses in [fromIso, toIso): an array. */
  day(pairingId: string, fromIso: string, toIso: string): Promise<GatewayResult>;
  /** The caller's newest 50 notices: id, kind, pairing_id, payload, created_at, read_at. */
  listNotices(): Promise<GatewayResult>;
  markNoticesRead(ids: readonly string[]): Promise<GatewayResult>;
}
