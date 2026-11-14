import { AS_NEEDED_COPY, notAsNeededText, recentNotice } from '@/domain/as-needed-copy';

import type { AsNeededErrorCode } from '../as-needed-types';

import type { DbError } from './gateway';
import { RPC_MESSAGES, type PlainError } from './rpc-errors';

export type AsNeededOperation = 'record' | 'withdraw';

export interface AsNeededErrorContext {
  /** The medicine's name, for the sentences that carry it. */
  name: string;
  /** For "12 minutes ago". */
  now: Date;
}

function dateFrom(iso: string | undefined): Date | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Plain-language as-needed errors (it-9 D5). No SQLSTATE is ever shown. */
export function asNeededErrorFrom(
  error: DbError,
  operation: AsNeededOperation,
  context: AsNeededErrorContext,
): PlainError<AsNeededErrorCode> {
  if (error.kind === 'network') {
    // The answer may be lost after the write: the outcome is unknown, never "nothing happened".
    const message = operation === 'record' ? AS_NEEDED_COPY.networkRecord : AS_NEEDED_COPY.networkUndo;
    return { code: 'NETWORK', message };
  }
  if (error.kind === 'auth') return { code: 'SIGNED_OUT', message: RPC_MESSAGES.signedOut };
  switch (error.code) {
    case 'MDO01':
      return { code: 'NOT_FOUND', message: AS_NEEDED_COPY.notFound };
    case 'MDO02':
      return { code: 'STOPPED', message: RPC_MESSAGES.stopped };
    case 'MDR01':
      return { code: 'NOT_AS_NEEDED', message: notAsNeededText(context.name) };
    case 'MDR02':
      return {
        code: 'RECENT_INTAKE',
        message: recentNotice(context.name, dateFrom(error.details), context.now),
      };
    case 'MDU01':
      return { code: 'UNDO_EXPIRED', message: AS_NEEDED_COPY.undoExpired };
    default:
      return { code: 'NOT_FOUND', message: RPC_MESSAGES.unknown };
  }
}
