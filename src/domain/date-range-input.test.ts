import {
  boundsAround,
  clampDay,
  DEFAULT_DAY_BOUNDS,
  RECORD_DAY_BOUNDS,
  setFrom,
  setTo,
} from './date-range-input';

const TODAY = '2026-09-21';
const RECORDS = boundsAround(TODAY, RECORD_DAY_BOUNDS);
const RANGE = { from: '2026-09-14', to: '2026-09-20' };

describe('bounds (it-19 D7)', () => {
  it('records go back 366 days and stop at today', () => {
    expect(RECORD_DAY_BOUNDS).toEqual({ minDays: -366, maxDays: 0 });
    expect(RECORDS).toEqual({ min: '2025-09-20', max: '2026-09-21' });
  });

  it('other dates default to 90 days back and 365 ahead', () => {
    expect(DEFAULT_DAY_BOUNDS).toEqual({ minDays: -90, maxDays: 365 });
    expect(boundsAround(TODAY, DEFAULT_DAY_BOUNDS)).toEqual({ min: '2026-06-23', max: '2027-09-21' });
  });

  it('clampDay keeps a day inside the bounds and rejects invalid keys', () => {
    expect(clampDay('2026-10-01', RECORDS)).toBe('2026-09-21');
    expect(clampDay('2020-01-01', RECORDS)).toBe('2025-09-20');
    expect(clampDay('2026-09-01', RECORDS)).toBe('2026-09-01');
    expect(clampDay('2026-02-30', RECORDS)).toBeNull();
    expect(clampDay('soon', RECORDS)).toBeNull();
  });
});

describe('setFrom', () => {
  it('moves only "from" when it stays on or before "to"', () => {
    expect(setFrom(RANGE, '2026-09-10', RECORDS)).toEqual({
      range: { from: '2026-09-10', to: '2026-09-20' },
      announcement: null,
    });
    expect(setFrom(RANGE, '2026-09-20', RECORDS).range).toEqual({ from: '2026-09-20', to: '2026-09-20' });
  });

  it('a "from" after "to" moves "to" with it, and says so', () => {
    expect(setFrom(RANGE, '2026-09-21', RECORDS)).toEqual({
      range: { from: '2026-09-21', to: '2026-09-21' },
      announcement: 'To moved to Monday, 21 September 2026',
    });
  });

  it('is clamped to the bounds', () => {
    expect(setFrom(RANGE, '2027-01-01', RECORDS).range).toEqual({ from: '2026-09-21', to: '2026-09-21' });
    expect(setFrom(RANGE, '2019-01-01', RECORDS).range.from).toBe('2025-09-20');
  });

  it('ignores an invalid day', () => {
    expect(setFrom(RANGE, 'nope', RECORDS)).toEqual({ range: RANGE, announcement: null });
  });
});

describe('setTo', () => {
  it('moves "to"', () => {
    expect(setTo(RANGE, '2026-09-21', RECORDS)).toEqual({
      range: { from: '2026-09-14', to: '2026-09-21' },
      announcement: null,
    });
  });

  it('is never before "from"', () => {
    expect(setTo(RANGE, '2026-09-01', RECORDS).range).toEqual({ from: '2026-09-14', to: '2026-09-14' });
  });

  it('is clamped to the bounds', () => {
    expect(setTo(RANGE, '2027-01-01', RECORDS).range.to).toBe('2026-09-21');
  });

  it('ignores an invalid day', () => {
    expect(setTo(RANGE, '2026-13-01', RECORDS)).toEqual({ range: RANGE, announcement: null });
  });
});
