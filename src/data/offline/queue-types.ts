import type { DbError } from '../supabase/gateway';

import type { OfflineStore } from './offline-store';
import type { AttentionItem, QueuedAction, QueuedActionKind } from './offline-types';
import type { SendOutcome } from './replay-policy';

/** Sends one queued action. Null = saved (or a replay of an earlier save). */
export type ActionSender = (item: QueuedAction, sentAt: Date) => Promise<DbError | null>;

export interface QueueDeps {
  store: OfflineStore;
  send: ActionSender;
  nowMs?: () => number;
  /** After any action is saved (the hub reloads Today). */
  onSaved?: () => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface SendResult {
  outcome: SendOutcome;
  error: DbError | null;
}

export interface QueueSnapshot {
  ownerId: string | null;
  items: readonly QueuedAction[];
  attention: readonly AttentionItem[];
}

export type EnqueueError = 'NO_ACCOUNT' | 'DUPLICATE' | 'FULL';

export interface EnqueueInput {
  doseId: string;
  action: QueuedActionKind;
  /** The tap, on the phone's clock. */
  actedAt: Date;
  label: string;
}
