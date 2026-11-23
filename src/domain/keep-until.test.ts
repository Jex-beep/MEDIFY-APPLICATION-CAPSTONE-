import { formatKeepUntil, keepUntilFrom } from './keep-until';

describe('the purge date on the reactivation prompt (it-16 D9)', () => {
  test('formats a calendar day the way the warning text does', () => {
    expect(formatKeepUntil('2027-12-14')).toBe('14 December 2027');
    expect(formatKeepUntil('2027-01-05')).toBe('5 January 2027');
  });

  test('never moves the day, whatever the device time zone', () => {
    // A Date parsed from "2027-12-15" is UTC midnight, the 14th west of Greenwich.
    expect(formatKeepUntil('2027-12-15')).toBe('15 December 2027');
    expect(formatKeepUntil('2028-02-29')).toBe('29 February 2028');
  });

  test('throws on anything that is not a real calendar day', () => {
    expect(() => formatKeepUntil('2027-02-30')).toThrow();
    expect(() => formatKeepUntil('14 December 2027')).toThrow();
    expect(() => formatKeepUntil('')).toThrow();
  });

  test('keepUntilFrom accepts only a real yyyy-mm-dd day, else null', () => {
    expect(keepUntilFrom('2027-12-14')).toBe('2027-12-14');
    expect(keepUntilFrom('2027-13-01')).toBeNull();
    expect(keepUntilFrom('2027-12-14T00:00:00Z')).toBeNull();
    expect(keepUntilFrom(null)).toBeNull();
    expect(keepUntilFrom(undefined)).toBeNull();
    expect(keepUntilFrom(20271214)).toBeNull();
    expect(keepUntilFrom({ date: '2027-12-14' })).toBeNull();
  });
});
