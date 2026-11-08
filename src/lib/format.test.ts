import {
  formatLongDate,
  formatMinutes,
  formatTime,
  formatWindow,
  keepUnitTogether,
  toDayKey,
} from './format';

describe('keepUnitTogether', () => {
  it('joins numbers and units with a non-breaking space', () => {
    expect(keepUnitTogether('500 mg')).toBe('500\u00A0mg');
    expect(keepUnitTogether('1000 IU capsule')).toBe('1000\u00A0IU capsule');
    expect(keepUnitTogether('tablet')).toBe('tablet');
  });
});

describe('formatTime', () => {
  it.each([
    [7, 30, '7:30\u00A0am'],
    [0, 5, '12:05\u00A0am'],
    [12, 0, '12:00\u00A0pm'],
    [20, 3, '8:03\u00A0pm'],
    [23, 59, '11:59\u00A0pm'],
  ])('formats %i:%i as %s', (h, m, expected) => {
    expect(formatTime(new Date(2026, 8, 16, h, m))).toBe(expected);
  });
});

describe('formatLongDate', () => {
  it('formats weekday, day, month and year', () => {
    expect(formatLongDate(new Date(2026, 8, 15))).toBe('Tuesday, 15 September 2026');
  });

  it('handles the first of January', () => {
    expect(formatLongDate(new Date(2027, 0, 1))).toBe('Friday, 1 January 2027');
  });
});

describe('formatWindow', () => {
  it('formats a range of minutes', () => {
    expect(formatWindow({ startMinutes: 6 * 60, endMinutes: 11 * 60 })).toBe(
      '6:00\u00A0am to 11:00\u00A0am',
    );
  });

  it('formats afternoon and evening', () => {
    expect(formatWindow({ startMinutes: 17 * 60, endMinutes: 22 * 60 })).toBe(
      '5:00\u00A0pm to 10:00\u00A0pm',
    );
  });
});

describe('formatMinutes / toDayKey', () => {
  it('formats minutes of day', () => {
    expect(formatMinutes(11 * 60)).toBe('11:00\u00A0am');
  });

  it('pads the day key', () => {
    expect(toDayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
