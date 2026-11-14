import { buildVTimezone, formatOffset } from './vtimezone';

describe('buildVTimezone', () => {
  it('Manila: one STANDARD block at +0800', () => {
    const lines = buildVTimezone('Asia/Manila', new Date('2026-11-11T00:00:00Z'), new Date('2029-11-12T00:00:00Z'));
    expect(lines).toEqual([
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Manila',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0800',
      'TZOFFSETTO:+0800',
      'END:STANDARD',
      'END:VTIMEZONE',
    ]);
  });

  it('New York 2027: DAYLIGHT at 14 Mar 02:00 and STANDARD at 7 Nov 02:00, in the old offset', () => {
    const text = buildVTimezone('America/New_York', new Date('2027-01-01T12:00:00Z'), new Date('2027-12-31T12:00:00Z')).join('\n');
    expect(text).toContain('BEGIN:DAYLIGHT\nDTSTART:20270314T020000\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nEND:DAYLIGHT');
    expect(text).toContain('BEGIN:STANDARD\nDTSTART:20271107T020000\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nEND:STANDARD');
    expect(text.startsWith('BEGIN:VTIMEZONE\nTZID:America/New_York\nBEGIN:STANDARD\nDTSTART:20270101T000000')).toBe(true);
  });

  it('opens with DAYLIGHT when the range starts in summer time', () => {
    const lines = buildVTimezone('America/New_York', new Date('2027-07-01T12:00:00Z'), new Date('2027-12-01T12:00:00Z'));
    expect(lines[2]).toBe('BEGIN:DAYLIGHT');
  });

  it('formats offsets', () => {
    expect(formatOffset(480)).toBe('+0800');
    expect(formatOffset(-300)).toBe('-0500');
    expect(formatOffset(330)).toBe('+0530');
    expect(formatOffset(0)).toBe('+0000');
  });
});
