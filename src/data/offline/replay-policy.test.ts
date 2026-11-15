import { backoffMs, MAX_BACKOFF_MS, outcomeOf } from './replay-policy';

const db = (code: string) => ({ kind: 'db' as const, code, message: '' });

describe('outcomeOf', () => {
  it('a success is saved', () => {
    expect(outcomeOf(null, 'confirm')).toBe('saved');
  });

  it('network keeps the action and retries (the outcome is unknown)', () => {
    expect(outcomeOf({ kind: 'network' }, 'confirm')).toBe('retry');
  });

  it('an ended session or another account pauses, never refuses', () => {
    expect(outcomeOf({ kind: 'auth' }, 'confirm')).toBe('pause');
    expect(outcomeOf(db('MDO03'), 'skip')).toBe('pause');
  });

  it('a confirm already logged elsewhere is alreadyRecorded; a skip of it is refused', () => {
    expect(outcomeOf(db('MDS02'), 'confirm')).toBe('alreadyRecorded');
    expect(outcomeOf(db('MDS02'), 'skip')).toBe('refused');
  });

  it.each(['MDO01', 'MDO02', 'MDS01', 'MDN01', 'MDL01', 'MDG01', 'MDT01', 'MDT02', 'MDV01'])(
    '%s is a rule refusal',
    (code) => {
      expect(outcomeOf(db(code), 'confirm')).toBe('refused');
    },
  );

  it.each(['PGRST202', 'XX000', '57014', ''])('unknown %s is retried, never dropped', (code) => {
    expect(outcomeOf(db(code), 'confirm')).toBe('retry');
  });
});

describe('backoffMs', () => {
  it('grows 2, 5, 10, 20 s, then stays at 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 50].map(backoffMs)).toEqual([0, 2000, 5000, 10000, 20000, MAX_BACKOFF_MS, MAX_BACKOFF_MS]);
  });
});
