/**
 * Offline mode on the phone (it-11, NFR-12 / NFR-13). Everything here is per account: no type
 * or file ever mixes two accounts.
 */
import type { PendingSync } from '../types';

export type QueuedActionKind = PendingSync['action'];

/** A confirm or skip written on this phone, waiting to reach Medify (it-11 D7). */
export interface QueuedAction {
  /** The idempotency key the server's ledger is keyed by (it-11 D4). */
  requestId: string;
  ownerId: string;
  doseId: string;
  action: QueuedActionKind;
  /** ISO, the phone's clock at the tap. The server measures elapsed time from it (D3). */
  actedAt: string;
  /** "Metformin 500 mg, 8:00 am", so the waiting list can name the dose after a restart. */
  label: string;
  /** Sends tried so far. Undo can take it off the queue only while this is 0. */
  attempts: number;
  /** ISO, or null before the first send. */
  lastAttemptAt: string | null;
}

/** Why a queued action left the queue without being saved. */
export type AttentionKind = 'refused' | 'alreadyRecorded';

/** A queued action the server did not save, kept until the person dismisses it (D7). */
export interface AttentionItem {
  requestId: string;
  doseId: string;
  action: QueuedActionKind;
  actedAt: string;
  label: string;
  kind: AttentionKind;
  /** The server's SQLSTATE (MDG01, ...), for the plain-language reason. */
  code: string;
  /** ISO time from the server's detail (e.g. when the dose was already logged). */
  detail?: string;
}

/** One account's queue file. */
export interface QueueFile {
  ownerId: string;
  items: readonly QueuedAction[];
  attention: readonly AttentionItem[];
}

/** The last Today read of one day, for one account (D9). Raw rows: re-mapped on read. */
export interface SavedDay {
  ownerId: string;
  dayKey: string;
  /** ISO. */
  savedAt: string;
  profile: unknown;
  rows: unknown[];
}

/** The server's limit (system_timing.offline_max_age_hours), mirrored for the phone's checks. */
export const OFFLINE_MAX_AGE_HOURS = 72;
/** Another account's queue older than this can never be saved and is deleted (D8). */
export const STALE_QUEUE_DAYS = 8;
export const MAX_QUEUED_ACTIONS = 100;
/** The server's guard cap (system_timing.guard_cap_minutes). */
export const GUARD_CAP_MINUTES = 120;
