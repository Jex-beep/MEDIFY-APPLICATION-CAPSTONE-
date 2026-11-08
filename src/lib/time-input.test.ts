import { formatHHmm, parseTimeInput } from './time-input';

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
