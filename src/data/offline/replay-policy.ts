import type { DbError } from '../supabase/gateway';

import type { AttentionItem, QueuedAction, QueuedActionKind } from './offline-types';

/**
 * What a send's answer means for the queued action (it-11 D7):
 *  - saved: on the server (or a replay of an earlier save); remove it.
 *  - alreadyRecorded: the dose was confirmed by another device; remove it, tell the person.
 *  - refused: the server's rules refused it; remove it from the queue, keep it as a notice.
 *  - retry: unknown outcome or a passing failure; keep it, try again later.
 *  - pause: wrong or ended session; keep it, send only under the same account.
 */
export type SendOutcome = 'saved' | 'alreadyRecorded' | 'refused' | 'retry' | 'pause';

/** Rule refusals: the same send can never succeed, so retrying would only hide the problem. */
const REFUSED = new Set(['MDO01', 'MDO02', 'MDS01', 'MDN01', 'MDL01', 'MDG01', 'MDT01', 'MDT02', 'MDV01']);

export function outcomeOf(error: DbError | null, action: QueuedActionKind): SendOutcome {
  if (error === null) return 'saved';
  if (error.kind === 'network') return 'retry';
  if (error.kind === 'auth') return 'pause';
  if (error.code === 'MDO03') return 'pause';
  if (error.code === 'MDS02') return action === 'confirm' ? 'alreadyRecorded' : 'refused';
  if (REFUSED.has(error.code)) return 'refused';
  // 5xx, a missing function, anything unknown: the outcome is not known, so never drop it.
  return 'retry';
}

const BACKOFF_MS = [2_000, 5_000, 10_000, 20_000] as const;
export const MAX_BACKOFF_MS = 30_000;

/** Wait before the next send after `failures` failed sends in a row (1 = the first failure). */
export function backoffMs(failures: number): number {
  if (failures <= 0) return 0;
  return BACKOFF_MS[failures - 1] ?? MAX_BACKOFF_MS;
}

/** The notice kept for an action the server did not save (refused, or logged elsewhere). */
export function noticeFor(item: QueuedAction, outcome: SendOutcome, error: DbError & { kind: 'db' }): AttentionItem {
  const detail = error.details && !Number.isNaN(Date.parse(error.details)) ? { detail: error.details } : {};
  return {
    requestId: item.requestId,
    doseId: item.doseId,
    action: item.action,
    actedAt: item.actedAt,
    label: item.label,
    kind: outcome === 'alreadyRecorded' ? 'alreadyRecorded' : 'refused',
    code: error.code,
    ...detail,
  };
}
