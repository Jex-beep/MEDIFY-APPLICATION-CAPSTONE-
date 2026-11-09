import { formatTime } from '@/lib/format';

import type { DbError } from './gateway';
import { doseErrorFrom, medicineErrorFrom, readErrorMessage, RPC_MESSAGES } from './rpc-errors';

const at = new Date(2026, 8, 16, 8, 3);
const db = (code: string, details?: string, hint?: string): DbError => ({ kind: 'db', code, message: 'x', details, hint });

describe('dose RPC errors (plan D12)', () => {
  it('maps each SQLSTATE to a code and a plain message', () => {
    expect(doseErrorFrom(db('MDO01'), 'confirm')).toEqual({ code: 'NOT_FOUND', message: RPC_MESSAGES.doseNotFound });
    expect(doseErrorFrom(db('MDO02'), 'skip')).toEqual({
      code: 'NOT_FOUND',
      message: 'This medicine has been stopped, so this dose can no longer be recorded.',
    });
    expect(doseErrorFrom(db('MDS02', at.toISOString()), 'confirm')).toEqual({
      code: 'ALREADY_RECORDED',
      message: `This dose was already logged at ${formatTime(at)}. You do not need to take it again.`,
    });
    expect(doseErrorFrom(db('MDS01'), 'confirm').message).toBe('This dose was already recorded as skipped.');
    expect(doseErrorFrom(db('MDS01'), 'skip').message).toBe(
      'This dose can no longer be skipped, because its time has passed or it is already recorded.',
    );
    expect(doseErrorFrom(db('MDG01', at.toISOString(), at.toISOString()), 'confirm', 'Metformin')).toEqual({
      code: 'GUARD_ACTIVE',
      message: `You logged Metformin at ${formatTime(at)}. You do not need to take it again right now.`,
    });
    expect(doseErrorFrom(db('MDN01', undefined, at.toISOString()), 'confirm')).toEqual({
      code: 'NOT_OPEN_YET',
      message: `You can confirm this dose from ${formatTime(at)}.`,
    });
    expect(doseErrorFrom(db('MDL01'), 'confirm').code).toBe('LATE_WINDOW_CLOSED');
    expect(doseErrorFrom(db('MDL02'), 'confirm')).toEqual({
      code: 'ALREADY_RECORDED',
      message: 'This dose was marked as not confirmed. Use "I took this late" to record it.',
    });
    expect(doseErrorFrom(db('MDU01'), 'withdraw').code).toBe('UNDO_EXPIRED');
  });

  it('copes with missing or unreadable detail times', () => {
    expect(doseErrorFrom(db('MDS02', 'garbage'), 'confirm').message).toContain('an earlier time');
    expect(doseErrorFrom(db('MDG01'), 'confirm').message).toContain('this medicine at a moment ago');
    expect(doseErrorFrom(db('MDN01'), 'confirm').message).toBe('You cannot confirm this dose yet.');
  });

  it('never claims nothing was recorded when the network fails on a write', () => {
    const result = doseErrorFrom({ kind: 'network' }, 'confirm');
    expect(result).toEqual({
      code: 'NETWORK',
      message:
        'We could not reach Medify, so we cannot tell whether this was recorded. Check your connection, then look at this dose again before trying.',
    });
    expect(result.message).not.toMatch(/nothing was recorded/i);
  });

  it('maps an ended session and unknown errors', () => {
    expect(doseErrorFrom({ kind: 'auth' }, 'skip')).toEqual({
      code: 'SIGNED_OUT',
      message: 'You have been signed out. Please sign in again.',
    });
    expect(doseErrorFrom(db('23505'), 'confirm')).toEqual({ code: 'NOT_FOUND', message: RPC_MESSAGES.unknown });
  });
});

describe('medicine RPC errors and reads (plan D12)', () => {
  it('maps each SQLSTATE', () => {
    expect(medicineErrorFrom(db('MDO01')).code).toBe('NOT_FOUND');
    expect(medicineErrorFrom(db('MDV01'))).toEqual({
      code: 'VALIDATION',
      message: 'Some details could not be saved. Check the form and try again.',
    });
    expect(medicineErrorFrom(db('MDS03'), 'Amlodipine')).toEqual({ code: 'ALREADY_STOPPED', message: 'Amlodipine is already stopped.' });
    expect(medicineErrorFrom(db('MDS04'), 'Amlodipine')).toEqual({
      code: 'NOT_STOPPED',
      message: 'Amlodipine is already on your schedule.',
    });
    expect(medicineErrorFrom(db('XX000')).message).toBe(RPC_MESSAGES.unknown);
    expect(medicineErrorFrom({ kind: 'network' }).code).toBe('NETWORK');
    expect(medicineErrorFrom({ kind: 'auth' }).code).toBe('SIGNED_OUT');
  });

  it('gives a read message for each failure', () => {
    expect(readErrorMessage({ kind: 'network' })).toBe('We could not reach Medify. Check your internet connection and try again.');
    expect(readErrorMessage({ kind: 'auth' })).toBe(RPC_MESSAGES.signedOut);
    expect(readErrorMessage(db('42P01'))).toBe(RPC_MESSAGES.unknown);
  });
});
