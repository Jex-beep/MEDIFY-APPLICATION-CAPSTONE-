import { ReadError } from './read-error';
import {
  accessLostMessage,
  assertPairing,
  assertRange,
  assertTrend,
  assertWeekStart,
  checkHistoryQuery,
  RECORD_MESSAGES,
  recordReadError,
} from './record-errors';

const thrown = (fn: () => unknown): ReadError => {
  try {
    fn();
  } catch (e) {
    return e as ReadError;
  }
  throw new Error('expected a throw');
};

describe('recordReadError (it-6 D5)', () => {
  it('maps every kind to a plain message', () => {
    expect(recordReadError({ kind: 'network' })).toMatchObject({
      kind: 'network',
      message: 'We could not reach Medify. Check your internet connection and try again.',
    });
    expect(recordReadError({ kind: 'auth' })).toMatchObject({ kind: 'auth', message: RECORD_MESSAGES.signedOut });
    expect(recordReadError({ kind: 'db', code: 'MDV01', message: 'x' })).toMatchObject({
      kind: 'invalid',
      message: 'Choose a date range of up to one year, with the start on or before the end.',
    });
    expect(recordReadError({ kind: 'db', code: 'MDP01', message: 'x' })).toMatchObject({
      kind: 'accessLost',
      message:
        "You can no longer see this person's record. They may have paused or ended the arrangement, or their account isn't active.",
    });
    expect(recordReadError({ kind: 'db', code: 'XX000', message: 'x' })).toMatchObject({
      kind: 'db',
      message: RECORD_MESSAGES.unknown,
    });
    expect(accessLostMessage('Rosa')).toMatch(/^You can no longer see Rosa's record\./);
  });
});

describe('checks before any call', () => {
  const q = { from: '2026-09-14', to: '2026-09-20', sort: 'dateDesc' as const, offset: 0, limit: 25 };

  it('ranges: order, length, and real days', () => {
    expect(() => assertRange('2025-09-21', '2026-09-21')).not.toThrow();
    expect(thrown(() => assertRange('2025-09-20', '2026-09-21')).kind).toBe('invalid');
    expect(thrown(() => assertRange('2026-09-20', '2026-09-14')).kind).toBe('invalid');
    expect(thrown(() => assertRange('2026-02-30', '2026-03-01')).kind).toBe('invalid');
    expect(thrown(() => assertRange('', '2026-03-01')).kind).toBe('invalid');
  });

  it('trend spans: 92 days of weeks, a year of months', () => {
    expect(() => assertTrend('2026-06-01', '2026-08-31', 'week')).not.toThrow();
    expect(thrown(() => assertTrend('2026-06-01', '2026-09-01', 'week')).kind).toBe('invalid');
    expect(() => assertTrend('2025-10-01', '2026-09-30', 'month')).not.toThrow();
  });

  it('history queries', () => {
    expect(checkHistoryQuery({ ...q, search: '  met ' })).toBe('met');
    expect(checkHistoryQuery({ ...q, search: '   ' })).toBeNull();
    expect(checkHistoryQuery(q)).toBeNull();
    for (const bad of [
      { limit: 0 },
      { limit: 101 },
      { limit: 2.5 },
      { offset: -1 },
      { offset: 5001 },
      { search: 'a'.repeat(61) },
      { medicationId: '' },
    ]) {
      expect(thrown(() => checkHistoryQuery({ ...q, ...bad })).kind).toBe('invalid');
    }
    expect(checkHistoryQuery({ ...q, search: 'a'.repeat(60) })).toHaveLength(60);
  });

  it('pairing ids', () => {
    expect(() => assertPairing('0b6c3c2e-4444-4a8e-9a54-6a1f7a0e0004')).not.toThrow();
    expect(thrown(() => assertPairing('not-a-uuid'))).toMatchObject({ kind: 'accessLost', message: accessLostMessage() });
  });

  it('a report week starts on a valid Monday (it-14)', () => {
    expect(() => assertWeekStart('2026-09-14')).not.toThrow();
    for (const bad of ['2026-09-15', '2026-09-20', '2026-02-30', '14-09-2026', '']) {
      expect(thrown(() => assertWeekStart(bad)).kind).toBe('invalid');
    }
  });
});
