import { formatTime } from '@/lib/format';

import type { DoseErrorCode, MedicineErrorCode } from '../types';

import type { DbError } from './gateway';

/**
 * Plain-language errors (plan D12, NFR-04). A SQLSTATE is never shown, and nothing personal
 * (phone numbers, tokens) is logged or echoed.
 */
export const RPC_MESSAGES = {
  doseNotFound: 'We could not find this dose. Please refresh and try again.',
  medicineNotFound:
    'We could not find this medicine. It may have been removed. Go back to your list and try again.',
  stopped: 'This medicine has been stopped, so this dose can no longer be recorded.',
  skippedAlready: 'This dose was already recorded as skipped.',
  cannotSkip:
    'This dose can no longer be skipped, because its time has passed or it is already recorded.',
  lateClosed: 'It is now too late to record this dose as taken.',
  useLate: 'This dose was marked as not confirmed. Use "I took this late" to record it.',
  undoExpired: 'Undo is no longer available for this dose. It stays recorded as it is.',
  validation: 'Some details could not be saved. Check the form and try again.',
  /** The response may be lost after the write, so never claim nothing was recorded. */
  networkDoseWrite:
    'We could not reach Medify, so we cannot tell whether this was recorded. Check your connection, then look at this dose again before trying.',
  networkMedicineWrite:
    'We could not reach Medify, so we cannot tell whether your change was saved. Check your connection, then look at your list before trying again.',
  networkRead: 'We could not reach Medify. Check your internet connection and try again.',
  /** A write succeeded but its result could not be read back: never invite a retry. */
  savedNotRefreshed:
    'Your medicine was saved, but we could not refresh the list. Go back to your list to see it.',
  changedNotRefreshed:
    'Your change was saved, but we could not refresh your list. Go back to your list to see it.',
  // Today has no pull-to-refresh; it reloads on the hub signal and every 30 s.
  recordedNotRefreshed: {
    confirm:
      'This was recorded, but we could not refresh Today yet. It will update in a moment, so you do not need to do it again.',
    skip: 'This dose was recorded as skipped, but we could not refresh Today yet. It will update in a moment, so you do not need to do it again.',
    withdraw:
      'This dose is no longer logged as taken, but we could not refresh Today yet. It will update in a moment.',
  },
  signedOut: 'You have been signed out. Please sign in again.',
  /** it-11: the phone's time for a queued action could not be used. */
  timeOutOfBounds:
    'This was recorded on your phone too long ago, or the phone’s clock changed, so Medify could not save it. Check this dose on Today.',
  /** it-11: another device changed the dose after the tap on this phone. */
  changedElsewhere:
    'This dose was changed on another device after you tapped on this phone, so the phone’s entry was not saved. Check this dose on Today.',
  unknown: 'Something went wrong on our side. Try again in a moment.',
} as const;

export type DoseOperation = 'confirm' | 'skip' | 'withdraw';

export interface PlainError<C extends string> {
  code: C;
  message: string;
}

function timeFrom(iso: string | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : formatTime(parsed);
}

function transportError<C extends string>(error: DbError, networkMessage: string): PlainError<C> | null {
  if (error.kind === 'network') return { code: 'NETWORK' as C, message: networkMessage };
  if (error.kind === 'auth') return { code: 'SIGNED_OUT' as C, message: RPC_MESSAGES.signedOut };
  return null;
}

/** A dose RPC error. `medicationName` fills the guard message ("You logged {name} at …"). */
export function doseErrorFrom(
  error: DbError,
  operation: DoseOperation,
  medicationName = 'this medicine',
): PlainError<DoseErrorCode> {
  const transport = transportError<DoseErrorCode>(error, RPC_MESSAGES.networkDoseWrite);
  if (transport) return transport;
  if (error.kind !== 'db') return { code: 'NOT_FOUND', message: RPC_MESSAGES.unknown };
  const fail = (code: DoseErrorCode, message: string) => ({ code, message });
  switch (error.code) {
    case 'MDO01':
      return fail('NOT_FOUND', RPC_MESSAGES.doseNotFound);
    case 'MDO02':
      return fail('NOT_FOUND', RPC_MESSAGES.stopped);
    case 'MDS02':
      return fail(
        'ALREADY_RECORDED',
        `This dose was already logged at ${timeFrom(error.details) ?? 'an earlier time'}. You do not need to take it again.`,
      );
    case 'MDS01':
      return fail('ALREADY_RECORDED', operation === 'skip' ? RPC_MESSAGES.cannotSkip : RPC_MESSAGES.skippedAlready);
    case 'MDG01':
      return fail(
        'GUARD_ACTIVE',
        `You logged ${medicationName} at ${timeFrom(error.details) ?? 'a moment ago'}. You do not need to take it again right now.`,
      );
    case 'MDN01': {
      const opens = timeFrom(error.hint);
      return fail('NOT_OPEN_YET', opens ? `You can confirm this dose from ${opens}.` : 'You cannot confirm this dose yet.');
    }
    case 'MDL01':
      return fail('LATE_WINDOW_CLOSED', RPC_MESSAGES.lateClosed);
    case 'MDL02':
      return fail('ALREADY_RECORDED', RPC_MESSAGES.useLate);
    case 'MDU01':
      return fail('UNDO_EXPIRED', RPC_MESSAGES.undoExpired);
    case 'MDT01':
      return fail('ALREADY_RECORDED', RPC_MESSAGES.timeOutOfBounds);
    case 'MDT02':
      return fail('ALREADY_RECORDED', RPC_MESSAGES.changedElsewhere);
    default:
      return fail('NOT_FOUND', RPC_MESSAGES.unknown);
  }
}

/** A medicine RPC error. `name` fills the stop / start messages. */
export function medicineErrorFrom(error: DbError, name = 'This medicine'): PlainError<MedicineErrorCode> {
  const transport = transportError<MedicineErrorCode>(error, RPC_MESSAGES.networkMedicineWrite);
  if (transport) return transport;
  if (error.kind !== 'db') return { code: 'NOT_FOUND', message: RPC_MESSAGES.unknown };
  switch (error.code) {
    case 'MDO01':
      return { code: 'NOT_FOUND', message: RPC_MESSAGES.medicineNotFound };
    case 'MDV01':
      return { code: 'VALIDATION', message: RPC_MESSAGES.validation };
    case 'MDS03':
      return { code: 'ALREADY_STOPPED', message: `${name} is already stopped.` };
    case 'MDS04':
      return { code: 'NOT_STOPPED', message: `${name} is already on your schedule.` };
    default:
      return { code: 'NOT_FOUND', message: RPC_MESSAGES.unknown };
  }
}

/** The message for a failed read (Today, Medicines). */
export function readErrorMessage(error: DbError): string {
  if (error.kind === 'network') return RPC_MESSAGES.networkRead;
  if (error.kind === 'auth') return RPC_MESSAGES.signedOut;
  return RPC_MESSAGES.unknown;
}
