import {
  containsDay,
  daysIn,
  isSoFar,
  kindOfRange,
  lastCompleteWeek,
  monthOf,
  nextWeek,
  previousMonth,
  previousWeek,
  rangeFileSegment,
  RANGE_ERRORS,
  rangeLabel,
  recentMonths,
  recentWeeks,
  shortMonthLabel,
  shortRangeLabel,
  spanDays,
  validateRange,
  weekOf,
} from './record-range';

const r = (from: string, to: string) => ({ from, to });

describe('weeks and months (D4)', () => {
  it('weeks run Monday to Sunday (157: 14-20 Sep 2026)', () => {
    expect(weekOf('2026-09-14')).toEqual(r('2026-09-14', '2026-09-20'));
    expect(weekOf('2026-09-20')).toEqual(r('2026-09-14', '2026-09-20'));
    expect(weekOf('2026-09-17')).toEqual(r('2026-09-14', '2026-09-20'));
  });

  it('crosses a month and a year boundary', () => {
    expect(weekOf('2026-10-01')).toEqual(r('2026-09-28', '2026-10-04'));
    expect(weekOf('2027-01-01')).toEqual(r('2026-12-28', '2027-01-03'));
    expect(previousWeek(r('2027-01-04', '2027-01-10'))).toEqual(r('2026-12-28', '2027-01-03'));
    expect(nextWeek(r('2026-12-28', '2027-01-03'))).toEqual(r('2027-01-04', '2027-01-10'));
  });

  it('months, including February in a leap year', () => {
    expect(monthOf('2028-02-10')).toEqual(r('2028-02-01', '2028-02-29'));
    expect(monthOf('2026-02-10')).toEqual(r('2026-02-01', '2026-02-28'));
    expect(previousMonth(r('2027-01-01', '2027-01-31'))).toEqual(r('2026-12-01', '2026-12-31'));
  });

  it('the last complete week, on a Monday and on a Sunday', () => {
    expect(lastCompleteWeek('2026-09-21')).toEqual(r('2026-09-14', '2026-09-20'));
    expect(lastCompleteWeek('2026-09-20')).toEqual(r('2026-09-07', '2026-09-13'));
  });

  it('kinds, spans and days', () => {
    expect(kindOfRange(r('2026-09-14', '2026-09-20'))).toBe('week');
    expect(kindOfRange(r('2026-09-01', '2026-09-30'))).toBe('month');
    expect(kindOfRange(r('2026-09-02', '2026-09-30'))).toBe('custom');
    expect(spanDays(r('2026-09-14', '2026-09-20'))).toBe(7);
    expect(daysIn(r('2026-09-29', '2026-10-01'))).toEqual(['2026-09-29', '2026-09-30', '2026-10-01']);
    expect(containsDay(r('2026-09-14', '2026-09-20'), '2026-09-20')).toBe(true);
    expect(containsDay(r('2026-09-14', '2026-09-20'), '2026-09-21')).toBe(false);
    expect(isSoFar(r('2026-09-14', '2026-09-20'), '2026-09-16')).toBe(true);
    expect(isSoFar(r('2026-09-14', '2026-09-20'), '2026-09-21')).toBe(false);
  });
});

describe('labels', () => {
  it('rangeLabel shapes', () => {
    expect(rangeLabel(r('2026-09-14', '2026-09-20'))).toBe('14 – 20 September 2026');
    expect(rangeLabel(r('2026-09-28', '2026-10-04'))).toBe('28 September – 4 October 2026');
    expect(rangeLabel(r('2026-12-28', '2027-01-03'))).toBe('28 December 2026 – 3 January 2027');
    expect(rangeLabel(r('2026-09-01', '2026-09-30'))).toBe('September 2026');
    expect(rangeLabel(r('2026-09-14', '2026-09-14'))).toBe('14 September 2026');
  });

  it('shortRangeLabel shapes', () => {
    expect(shortRangeLabel(r('2026-09-14', '2026-09-20'))).toBe('14 – 20 Sep');
    expect(shortRangeLabel(r('2026-09-01', '2026-09-30'), true)).toBe('1 – 30 Sep 2026');
    expect(shortRangeLabel(r('2026-09-28', '2026-10-04'))).toBe('28 Sep – 4 Oct');
    expect(shortRangeLabel(r('2026-12-28', '2027-01-03'))).toBe('28 Dec 2026 – 3 Jan 2027');
    expect(shortRangeLabel(r('2026-09-14', '2026-09-14'), true)).toBe('14 Sep 2026');
  });

  it('shortMonthLabel is the short month and the year', () => {
    expect(shortMonthLabel(r('2026-08-01', '2026-08-31'))).toBe('Aug 2026');
    expect(shortMonthLabel(r('2027-01-01', '2027-01-31'))).toBe('Jan 2027');
  });

  it('rangeFileSegment is ASCII for every shape', () => {
    const names = [
      rangeFileSegment(r('2026-09-14', '2026-09-20')),
      rangeFileSegment(r('2026-09-28', '2026-10-04')),
      rangeFileSegment(r('2026-12-28', '2027-01-03')),
      rangeFileSegment(r('2026-09-14', '2026-09-14')),
    ];
    expect(names).toEqual([
      '14-20-Sep-2026',
      '28-Sep-4-Oct-2026',
      '28-Dec-2026-3-Jan-2027',
      '14-Sep-2026',
    ]);
    names.forEach((n) => expect(n).toMatch(/^[\x20-\x7e]+$/));
  });
});

describe('validateRange (FR-41)', () => {
  const today = '2026-09-21';
  it('accepts up to 366 days ending today', () => {
    expect(validateRange(r('2025-09-21', '2026-09-21'), today)).toEqual({ ok: true });
  });
  it('rejects each bad range with its message', () => {
    expect(validateRange(r('2026-09-20', '2026-09-14'), today)).toEqual({ ok: false, error: RANGE_ERRORS.order });
    expect(validateRange(r('bad', '2026-09-14'), today)).toEqual({ ok: false, error: RANGE_ERRORS.order });
    expect(validateRange(r('2025-09-20', '2026-09-21'), today)).toEqual({ ok: false, error: RANGE_ERRORS.tooLong });
    expect(validateRange(r('2026-09-14', '2026-09-22'), today)).toEqual({ ok: false, error: RANGE_ERRORS.future });
    expect(RANGE_ERRORS).toEqual({
      order: 'Choose a start date on or before the end date.',
      tooLong: 'Choose a range of up to one year.',
      future: 'Choose an end date on or before today.',
    });
  });
});

describe('pickers', () => {
  it('recent weeks, newest first, bounded by the earliest dose', () => {
    expect(recentWeeks('2026-09-16', '2026-09-02')).toEqual([
      r('2026-09-14', '2026-09-20'),
      r('2026-09-07', '2026-09-13'),
      r('2026-08-31', '2026-09-06'),
    ]);
    expect(recentWeeks('2026-09-16', null)).toEqual([r('2026-09-14', '2026-09-20')]);
    expect(recentWeeks('2026-09-16', '2025-01-01', 2)).toHaveLength(2);
  });

  it('recent months', () => {
    expect(recentMonths('2026-09-16', '2026-07-31')).toEqual([
      r('2026-09-01', '2026-09-30'),
      r('2026-08-01', '2026-08-31'),
      r('2026-07-01', '2026-07-31'),
    ]);
    expect(recentMonths('2026-09-16', null)).toHaveLength(1);
  });
});
