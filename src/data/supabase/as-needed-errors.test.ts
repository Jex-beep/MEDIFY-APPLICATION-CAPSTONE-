import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { NBSP } from '@/lib/format';

import { asNeededErrorFrom } from './as-needed-errors';
import { RPC_MESSAGES } from './rpc-errors';

const db = (code: string, details?: string) => ({ kind: 'db' as const, code, message: 'x', details });
const now = new Date(2026, 10, 13, 14, 5);
const ctx = { name: 'Paracetamol', now };

describe('asNeededErrorFrom (it-9 D5)', () => {
  it.each([
    [db('MDO01'), 'record', 'NOT_FOUND', AS_NEEDED_COPY.notFound],
    [db('MDO02'), 'record', 'STOPPED', RPC_MESSAGES.stopped],
    [db('MDR01'), 'record', 'NOT_AS_NEEDED', 'Paracetamol now has set times, so its doses are on your schedule. Nothing was recorded.'],
    [db('MDU01'), 'withdraw', 'UNDO_EXPIRED', 'Undo is no longer available for this dose. It stays recorded.'],
    [db('MDV01'), 'record', 'NOT_FOUND', RPC_MESSAGES.unknown],
    [db('XX000'), 'withdraw', 'NOT_FOUND', RPC_MESSAGES.unknown],
    [{ kind: 'network' as const }, 'record', 'NETWORK', AS_NEEDED_COPY.networkRecord],
    [{ kind: 'network' as const }, 'withdraw', 'NETWORK', AS_NEEDED_COPY.networkUndo],
    [{ kind: 'auth' as const }, 'record', 'SIGNED_OUT', RPC_MESSAGES.signedOut],
  ] as const)('%o (%s) → %s', (error, operation, code, message) => {
    expect(asNeededErrorFrom(error, operation, ctx)).toEqual({ code, message });
  });

  it('MDR02 carries the last time from the detail, and how long ago', () => {
    const last = new Date(2026, 10, 13, 13, 53).toISOString();
    expect(asNeededErrorFrom(db('MDR02', last), 'record', ctx)).toEqual({
      code: 'RECENT_INTAKE',
      message: `You recorded Paracetamol at 1:53${NBSP}pm, 12 minutes ago. Record another dose only if you took another one.`,
    });
  });

  it('MDR02 with an unreadable detail still asks, without a time', () => {
    expect(asNeededErrorFrom(db('MDR02', 'soon'), 'record', ctx).message).toBe(
      'You recorded Paracetamol a short while ago. Record another dose only if you took another one.',
    );
    expect(asNeededErrorFrom(db('MDR02'), 'record', ctx).code).toBe('RECENT_INTAKE');
  });

  it('only the record message promises that trying again is harmless', () => {
    expect(AS_NEEDED_COPY.networkRecord).toMatch(/will not record it twice/);
    expect(AS_NEEDED_COPY.networkUndo).not.toMatch(/twice/);
  });
});
