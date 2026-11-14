import {
  isValidTimeZone,
  offsetMinutesAt,
  resolveTimeZone,
  UnsupportedTimeZoneError,
  zonedParts,
  zonedToUtc,
} from './zoned-time';

describe('zonedParts', () => {
  it('reads the Manila wall clock', () => {
    expect(zonedParts(new Date('2026-11-12T00:30:07Z'), 'Asia/Manila')).toEqual({
      dayKey: '2026-11-12',
      hhmm: '08:30',
      seconds: 7,
    });
  });

  it('writes midnight as 00:00', () => {
    expect(zonedParts(new Date('2026-11-11T16:00:00Z'), 'Asia/Manila').hhmm).toBe('00:00');
  });
});

describe('zonedToUtc and offsets', () => {
  it('converts a Manila wall time', () => {
    expect(zonedToUtc('2026-11-12', '08:00:00', 'Asia/Manila').toISOString()).toBe('2026-11-12T00:00:00.000Z');
    expect(offsetMinutesAt(new Date('2026-11-12T00:00:00Z'), 'Asia/Manila')).toBe(480);
  });

  it('gives New York -05:00 before 14 Mar 2027 and -04:00 after', () => {
    expect(offsetMinutesAt(new Date('2027-03-13T12:00:00Z'), 'America/New_York')).toBe(-300);
    expect(offsetMinutesAt(new Date('2027-03-15T12:00:00Z'), 'America/New_York')).toBe(-240);
    expect(zonedToUtc('2027-03-13', '08:00:00', 'America/New_York').toISOString()).toBe('2027-03-13T13:00:00.000Z');
    expect(zonedToUtc('2027-03-15', '08:00:00', 'America/New_York').toISOString()).toBe('2027-03-15T12:00:00.000Z');
  });

  it('a skipped time (02:30 on the spring-forward day) moves forward to 03:30 EDT', () => {
    const at = zonedToUtc('2027-03-14', '02:30:00', 'America/New_York');
    expect(at.toISOString()).toBe('2027-03-14T07:30:00.000Z');
    expect(zonedParts(at, 'America/New_York').hhmm).toBe('03:30');
  });

  it('a repeated time (01:30 on the fall-back day) takes the first one', () => {
    expect(zonedToUtc('2027-11-07', '01:30:00', 'America/New_York').toISOString()).toBe('2027-11-07T05:30:00.000Z');
  });
});

describe('isValidTimeZone and resolveTimeZone', () => {
  it('accepts real IANA zones only', () => {
    expect(isValidTimeZone('Asia/Manila')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('A;B')).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
  });

  it('uses the account zone, and the device zone only when the account has none', () => {
    expect(resolveTimeZone('Asia/Manila')).toBe('Asia/Manila');
    expect(isValidTimeZone(resolveTimeZone(null))).toBe(true);
    expect(isValidTimeZone(resolveTimeZone(''))).toBe(true);
  });

  it('falls back to UTC when the account has no zone and the device gives none', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => {
      throw new Error('no Intl');
    });
    expect(resolveTimeZone(null)).toBe('UTC');
    spy.mockRestore();
  });

  it('refuses an account zone this engine cannot use instead of guessing another', () => {
    expect(() => resolveTimeZone('Mars/Base')).toThrow(UnsupportedTimeZoneError);
  });
});
