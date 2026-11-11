import type { DbError } from '../supabase/gateway';
import { ReadError } from '../supabase/read-error';
import { RPC_MESSAGES, type PlainError } from '../supabase/rpc-errors';

import type { AdminErrorCode } from './admin-types';

/** Plain-language administrator errors (it-7 D6, D8). No SQLSTATE is ever shown. */
export const ADMIN_ERROR_MESSAGES = {
  forbidden: 'Only administrators can do this.',
  stateChanged: "This account's status changed. The list has been refreshed.",
  notAllowed: "You can't change another administrator's account or your own.",
  notFound: 'This account no longer exists. The list has been refreshed.',
  invalid: 'Medify could not search the accounts that way. Clear the filters and try again.',
  invalidRange: 'Choose a period of up to one year, with the start on or before the end.',
  networkWrite:
    "We could not reach Medify, so we can't tell whether this went through. Check your connection, then look at the list again.",
  networkRead: RPC_MESSAGES.networkRead,
  signedOut: RPC_MESSAGES.signedOut,
  unknown: RPC_MESSAGES.unknown,
} as const;

/** A failed deactivate / reactivate. */
export function adminWriteError(error: DbError): PlainError<AdminErrorCode> {
  if (error.kind === 'network') return { code: 'NETWORK', message: ADMIN_ERROR_MESSAGES.networkWrite };
  if (error.kind === 'auth') return { code: 'SIGNED_OUT', message: ADMIN_ERROR_MESSAGES.signedOut };
  switch (error.code) {
    case '42501':
      return { code: 'FORBIDDEN', message: ADMIN_ERROR_MESSAGES.forbidden };
    case 'MDA03':
      return { code: 'STATE_CHANGED', message: ADMIN_ERROR_MESSAGES.stateChanged };
    case 'MDA06':
      return { code: 'NOT_ALLOWED', message: ADMIN_ERROR_MESSAGES.notAllowed };
    case 'MDO01':
      return { code: 'NOT_FOUND', message: ADMIN_ERROR_MESSAGES.notFound };
    case 'MDV01':
      return { code: 'INVALID', message: ADMIN_ERROR_MESSAGES.invalid };
    default:
      return { code: 'UNKNOWN', message: ADMIN_ERROR_MESSAGES.unknown };
  }
}

/** A failed list or audit read. `invalidMessage` explains an MDV01 for that screen. */
export function adminReadError(error: DbError, invalidMessage: string = ADMIN_ERROR_MESSAGES.invalid): ReadError {
  if (error.kind === 'network') return new ReadError('network', ADMIN_ERROR_MESSAGES.networkRead);
  if (error.kind === 'auth') return new ReadError('auth', ADMIN_ERROR_MESSAGES.signedOut);
  if (error.code === '42501') return new ReadError('accessLost', ADMIN_ERROR_MESSAGES.forbidden);
  if (error.code === 'MDV01') return new ReadError('invalid', invalidMessage);
  return new ReadError('db', ADMIN_ERROR_MESSAGES.unknown);
}
