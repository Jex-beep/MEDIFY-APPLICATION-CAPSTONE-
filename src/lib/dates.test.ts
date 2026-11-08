import {
  addDays,
  daysBetween,
  formatDayMonth,
  formatShortDate,
  formatWeekdayDayMonth,
  fromDayKey,
  isValidDayKey,
  toDayKey,
} from './dates';

describe('dates', () => {
  it('adds days across a month end and backwards', () => {
    expect(toDayKey(addDays(new Date(2026, 8, 29), 3))).toBe('2026-10-02');
    expect(toDayKey(addDays(new Date(2026, 0, 1), -1))).toBe('2025-12-31');
  });

  it('counts whole days across DST changes and backwards', () => {
    // Europe and US clocks change in late March / early November.
    expect(daysBetween(new Date(2026, 2, 28), new Date(2026, 2, 30))).toBe(2);
    expect(daysBetween(new Date(2026, 10, 7, 23, 30), new Date(2026, 10, 2, 0, 5))).toBe(-5);
    expect(daysBetween(new Date(2026, 8, 16, 1), new Date(2026, 8, 16, 23))).toBe(0);
  });

  it('formats dates', () => {
    const d = new Date(2026, 9, 1);
    expect(formatShortDate(d)).toBe('1 Oct 2026');
    expect(formatDayMonth(d)).toBe('1 Oct');
    expect(formatWeekdayDayMonth(d)).toBe('Thursday, 1 October');
  });

  it('validates and parses day keys', () => {
    expect(isValidDayKey('2026-02-28')).toBe(true);
    expect(isValidDayKey('2026-02-30')).toBe(false);
    expect(isValidDayKey('2026-2-3')).toBe(false);
    expect(isValidDayKey(20260201)).toBe(false);
    expect(fromDayKey('2026-10-01')).toEqual(new Date(2026, 9, 1));
    expect(() => fromDayKey('nope')).toThrow();
  });
});
