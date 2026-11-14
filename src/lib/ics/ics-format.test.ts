import { escapeText, foldLine, formatLocal, formatUtc, MAX_LINE_OCTETS, serialize, utf8Length } from './ics-format';
import { unescapeText, unfold } from './test-parse';

const bytes = (s: string) => [...s].reduce((n, ch) => n + utf8Length(ch), 0);

describe('escapeText', () => {
  it('escapes backslash, semicolon, comma and line breaks', () => {
    expect(escapeText('a,b;c\\d\n')).toBe('a\\,b\\;c\\\\d\\n');
    expect(escapeText('x\r\ny\rz')).toBe('x\\ny\\nz');
  });

  it('drops other control characters and DEL', () => {
    expect(escapeText('a\u0000b\tc\u007Fd\u001B')).toBe('abcd');
  });

  it('round-trips through the test unescaper', () => {
    expect(unescapeText(escapeText('a,b;c\\d\n'))).toBe('a,b;c\\d\n');
  });
});

describe('foldLine', () => {
  const roundTrip = (line: string) => unfold(`${foldLine(line).join('\r\n')}\r\n`)[0];

  it('keeps every physical line within 75 octets and unfolds back exactly', () => {
    const line = `DESCRIPTION:${'x'.repeat(200)}`;
    const parts = foldLine(line);
    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((p) => expect(bytes(p)).toBeLessThanOrEqual(MAX_LINE_OCTETS));
    parts.slice(1).forEach((p) => expect(p.startsWith(' ')).toBe(true));
    expect(roundTrip(line)).toBe(line);
  });

  it.each(['ñ', '💊', 'あ'])('never splits a code point (%s)', (ch) => {
    const line = `SUMMARY:${ch.repeat(100)}`;
    const parts = foldLine(line);
    parts.forEach((p) => {
      expect(bytes(p)).toBeLessThanOrEqual(MAX_LINE_OCTETS);
      expect(p).not.toMatch(/[\uD800-\uDBFF]$/);
      expect(p).not.toMatch(/^ ?[\uDC00-\uDFFF]/);
    });
    expect(roundTrip(line)).toBe(line);
  });

  it('does not fold a line of exactly 75 octets', () => {
    expect(foldLine('a'.repeat(75))).toEqual(['a'.repeat(75)]);
    expect(foldLine('a'.repeat(76))).toHaveLength(2);
  });
});

describe('formatting', () => {
  it('writes local and UTC date-times', () => {
    expect(formatLocal('2026-11-12', '08:05')).toBe('20261112T080500');
    expect(formatUtc(new Date('2026-11-12T15:59:59Z'))).toBe('20261112T155959Z');
  });

  it('serialize joins with CRLF only and ends with CRLF', () => {
    const text = serialize(['BEGIN:VCALENDAR', `X:${'y'.repeat(100)}`, 'END:VCALENDAR']);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(unfold(text)).toEqual(['BEGIN:VCALENDAR', `X:${'y'.repeat(100)}`, 'END:VCALENDAR']);
  });
});
