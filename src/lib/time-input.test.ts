import { formatHHmm, fromClockParts, parseTimeInput, toClockParts, type ClockParts } from './time-input';

describe('parseTimeInput', () => {
  it.each([
    ['8', '08:00'],
    ['8am', '08:00'],
    ['8:00 AM', '08:00'],
    ['8.30pm', '20:30'],
    ['0830', '08:30'],
    ['830', '08:30'],
    ['20:00', '20:00'],
    [' 12 pm ', '12:00'],
    ['12am', '00:00'],
    ['8 a.m.', '08:00'],
    ['0:15', '00:15'],
  ])('accepts %p as %p', (text, expected) => {
    expect(parseTimeInput(text)).toBe(expected);
  });

  it.each(['25:00', '8:60', '13pm', '0am', 'abc', '', '8:0', '8 :00 xm'])('rejects %p', (text) => {
    expect(parseTimeInput(text)).toBeNull();
  });
});

describe('formatHHmm', () => {
  it('formats 24 h times for people', () => {
    expect(formatHHmm('08:00')).toBe('8:00 am');
    expect(formatHHmm('20:30')).toBe('8:30 pm');
    expect(formatHHmm('00:00')).toBe('12:00 am');
  });
});

describe('toClockParts / fromClockParts (it-19 F6)', () => {
  it.each([
    ['00:00', { hour12: 12, minute: 0, period: 'am' }],
    ['12:00', { hour12: 12, minute: 0, period: 'pm' }],
    ['23:59', { hour12: 11, minute: 59, period: 'pm' }],
    ['08:05', { hour12: 8, minute: 5, period: 'am' }],
    ['15:58', { hour12: 3, minute: 58, period: 'pm' }],
  ] as const)('%p is %p', (hhmm, parts) => {
    expect(toClockParts(hhmm)).toEqual(parts);
    expect(fromClockParts(parts)).toBe(hhmm);
  });

  it('round-trips every minute of the day', () => {
    for (let m = 0; m < 24 * 60; m += 1) {
      const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const parts = toClockParts(hhmm);
      expect(parts).not.toBeNull();
      expect(fromClockParts(parts!)).toBe(hhmm);
    }
  });

  it.each(['24:00', '8:00', '12:60', 'ab:cd', ''])('toClockParts rejects %p', (text) => {
    expect(toClockParts(text)).toBeNull();
  });

  it.each([
    { hour12: 0, minute: 0, period: 'am' },
    { hour12: 13, minute: 0, period: 'pm' },
    { hour12: 8, minute: 60, period: 'am' },
    { hour12: 8, minute: -1, period: 'am' },
    { hour12: 8.5, minute: 0, period: 'am' },
    { hour12: 8, minute: Number.NaN, period: 'am' },
    { hour12: 8, minute: 0, period: 'xm' },
  ])('fromClockParts rejects %p', (parts) => {
    expect(fromClockParts(parts as ClockParts)).toBeNull();
  });
});
