import type { CompanionErrorCode } from '../companion-types';

import type { DbError } from './gateway';
import { RPC_MESSAGES, type PlainError } from './rpc-errors';

/**
 * Plain-language companion errors (it-4 D17). No SQLSTATE is ever shown, and no one else's
 * number appears in a message.
 */
export const COMPANION_MESSAGES = {
  invalidPhone: 'Enter a Philippine mobile number, like 0917 555 0134.',
  ownNumber: "That's your own number. Ask someone else to be your companion.",
  alreadyCompanionFallback: 'This person is already your companion.',
  rateLimited: "You've sent several requests today. Try again tomorrow.",
  notFound: 'This request or arrangement has changed. Please refresh and try again.',
  accountInactive:
    "Reactivate your account first. Companion arrangements are paused while it isn't active.",
  networkWrite:
    "We could not reach Medify, so we can't tell whether this went through. Check your connection, then look at Companions again.",
  networkRead: RPC_MESSAGES.networkRead,
  doneNotRefreshed: 'Done, but Companions could not refresh. Pull down or reopen this screen.',
} as const;

export type CompanionContext = 'write' | 'read';

/** `companionName` fills "{name} is already your companion." */
export function companionErrorFrom(
  error: DbError,
  context: CompanionContext,
  companionName?: string | null,
): PlainError<CompanionErrorCode> {
  if (error.kind === 'network') {
    return {
      code: 'NETWORK',
      message: context === 'write' ? COMPANION_MESSAGES.networkWrite : COMPANION_MESSAGES.networkRead,
    };
  }
  if (error.kind === 'auth') return { code: 'SIGNED_OUT', message: RPC_MESSAGES.signedOut };
  switch (error.code) {
    case 'MDP02':
      return { code: 'INVALID_PHONE', message: COMPANION_MESSAGES.invalidPhone };
    case 'MDP04':
      return { code: 'OWN_NUMBER', message: COMPANION_MESSAGES.ownNumber };
    case 'MDP05':
      return {
        code: 'ALREADY_COMPANION',
        message: companionName
          ? `${companionName} is already your companion.`
          : COMPANION_MESSAGES.alreadyCompanionFallback,
      };
    case 'MDP03':
      return { code: 'RATE_LIMITED', message: COMPANION_MESSAGES.rateLimited };
    case 'MDA02':
      return { code: 'ACCOUNT_INACTIVE', message: COMPANION_MESSAGES.accountInactive };
    case 'MDP01':
    case 'MDV01':
      return { code: 'NOT_FOUND', message: COMPANION_MESSAGES.notFound };
    default:
      return { code: 'NOT_FOUND', message: RPC_MESSAGES.unknown };
  }
}
