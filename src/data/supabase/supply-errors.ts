import type { SupplyErrorCode } from '../supply-types';

import type { DbError } from './gateway';
import { RPC_MESSAGES, type PlainError } from './rpc-errors';

/** Plain-language supply errors (it-5 D9). No SQLSTATE is ever shown. */
export const SUPPLY_MESSAGES = {
  notFound: 'We could not find this medicine. Please refresh and try again.',
  invalidCount: 'Enter a whole number from 0 to 9999.',
  invalidThreshold: 'Choose when Medify should warn you.',
  networkWrite:
    'We could not reach Medify, so this may not have been saved. Check your connection and save again. Saving the same number twice does no harm.',
  networkRead: RPC_MESSAGES.networkRead,
  savedNotRefreshed: 'Saved, but Supply could not refresh. Reopen this screen to see the new count.',
} as const;

export type SupplyWrite = 'count' | 'threshold';

/** A write error. `write` picks the validation message. Reads use readErrorMessage. */
export function supplyErrorFrom(error: DbError, write: SupplyWrite): PlainError<SupplyErrorCode> {
  if (error.kind === 'network') return { code: 'NETWORK', message: SUPPLY_MESSAGES.networkWrite };
  if (error.kind === 'auth') return { code: 'SIGNED_OUT', message: RPC_MESSAGES.signedOut };
  switch (error.code) {
    case 'MDO01':
      return { code: 'NOT_FOUND', message: SUPPLY_MESSAGES.notFound };
    case 'MDV01':
      return {
        code: 'VALIDATION',
        message: write === 'count' ? SUPPLY_MESSAGES.invalidCount : SUPPLY_MESSAGES.invalidThreshold,
      };
    default:
      return { code: 'UNKNOWN', message: RPC_MESSAGES.unknown };
  }
}
