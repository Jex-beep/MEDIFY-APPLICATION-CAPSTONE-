import { ADMIN_ERROR_MESSAGES, adminReadError, adminWriteError } from './admin-errors';

const db = (code: string) => ({ kind: 'db' as const, code, message: 'raw' });

describe('admin errors (it-7 D6, D8)', () => {
  it.each([
    ['42501', 'FORBIDDEN', 'Only administrators can do this.'],
    ['MDA03', 'STATE_CHANGED', "This account's status changed. The list has been refreshed."],
    ['MDA06', 'NOT_ALLOWED', "You can't change another administrator's account or your own."],
    ['MDO01', 'NOT_FOUND', ADMIN_ERROR_MESSAGES.notFound],
    ['MDV01', 'INVALID', ADMIN_ERROR_MESSAGES.invalid],
    ['XX000', 'UNKNOWN', ADMIN_ERROR_MESSAGES.unknown],
  ])('write %s -> %s', (code, expected, message) => {
    expect(adminWriteError(db(code))).toEqual({ code: expected, message });
  });

  it('network and auth on a write', () => {
    expect(adminWriteError({ kind: 'network' }).code).toBe('NETWORK');
    expect(adminWriteError({ kind: 'auth' }).code).toBe('SIGNED_OUT');
  });

  it('read errors carry a plain message', () => {
    expect(adminReadError(db('42501'))).toMatchObject({ kind: 'accessLost', message: 'Only administrators can do this.' });
    expect(adminReadError(db('MDV01'), 'range')).toMatchObject({ kind: 'invalid', message: 'range' });
    expect(adminReadError({ kind: 'network' }).kind).toBe('network');
    expect(adminReadError({ kind: 'auth' }).kind).toBe('auth');
    expect(adminReadError(db('XX000')).message).not.toContain('XX000');
  });
});
