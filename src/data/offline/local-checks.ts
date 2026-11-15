import { formatTime } from '@/lib/format';

import { RPC_MESSAGES } from '../supabase/rpc-errors';
import type { DoseErrorCode, DoseView } from '../types';

import type { QueuedActionKind } from './offline-types';

export interface LocalRefusal {
  code: DoseErrorCode;
  message: string;
}

/**
 * Before an action is queued (it-11 D1): the dose as the phone sees it now (saved list plus
 * queue, worked out at the phone clock) must allow it. The server re-checks on every send;
 * this stops the phone from queueing what it already knows is wrong (a second dose inside a
 * guard, a dose not yet open, one already logged). Null = allowed.
 */
export function localRefusal(
  dose: DoseView,
  action: QueuedActionKind,
  isLate: boolean,
  nowMs: number,
): LocalRefusal | null {
  switch (dose.state) {
    case 'due':
      return null;
    case 'notYetOpen':
      return { code: 'NOT_OPEN_YET', message: `You can confirm this dose from ${formatTime(dose.opensAt)}.` };
    case 'guardBlocked': {
      const at = dose.blockedByLoggedAt ? formatTime(dose.blockedByLoggedAt) : 'a moment ago';
      return {
        code: 'GUARD_ACTIVE',
        message: `You logged ${dose.medication.name} at ${at}. You do not need to take it again right now.`,
      };
    }
    case 'loggedRecently':
    case 'confirmed':
    case 'confirmedLate': {
      const at = dose.loggedAt ? formatTime(dose.loggedAt) : 'an earlier time';
      return {
        code: 'ALREADY_RECORDED',
        message: `This dose was already logged at ${at}. You do not need to take it again.`,
      };
    }
    case 'skipped':
      return { code: 'ALREADY_RECORDED', message: RPC_MESSAGES.skippedAlready };
    case 'notConfirmed':
      return lateRefusal(dose, action, isLate, nowMs);
  }
}

function lateRefusal(dose: DoseView, action: QueuedActionKind, isLate: boolean, nowMs: number): LocalRefusal | null {
  if (action === 'skip') return { code: 'ALREADY_RECORDED', message: RPC_MESSAGES.cannotSkip };
  if (!isLate) return { code: 'ALREADY_RECORDED', message: RPC_MESSAGES.useLate };
  if (dose.lateDeadline && nowMs >= dose.lateDeadline.getTime()) {
    return { code: 'LATE_WINDOW_CLOSED', message: RPC_MESSAGES.lateClosed };
  }
  if (dose.lateOpensAt && nowMs < dose.lateOpensAt.getTime()) {
    return {
      code: 'GUARD_ACTIVE',
      message: `You can record this dose as taken late from ${formatTime(dose.lateOpensAt)}.`,
    };
  }
  return null;
}
