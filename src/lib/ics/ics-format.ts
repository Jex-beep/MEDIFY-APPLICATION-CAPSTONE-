/**
 * RFC 5545 text helpers (it-8 D3). Pure, no TextEncoder (Hermes): UTF-8 sizes are counted by
 * code point by hand.
 */

/** The longest physical line, in octets, without the CRLF (RFC 5545 §3.1). */
export const MAX_LINE_OCTETS = 75;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** TEXT escaping (§3.3.11). Line breaks become "\n"; other control characters are dropped. */
export function escapeText(value: string): string {
  return (
    value
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/[\u0000-\u001F\u007F]/g, '')
  );
}

/** UTF-8 length of one code point. */
export function utf8Length(codePoint: string): number {
  const cp = codePoint.codePointAt(0) ?? 0;
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  if (cp < 0x10000) return 3;
  return 4;
}

/**
 * Folds a content line into physical lines of at most 75 octets (§3.1). Continuation lines
 * start with one space, which counts towards the limit. A code point is never split.
 */
export function foldLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const len = utf8Length(ch);
    if (size + len > MAX_LINE_OCTETS) {
      out.push(current);
      current = ' ';
      size = 1;
    }
    current += ch;
    size += len;
  }
  out.push(current);
  return out;
}

/** "2026-11-12" and "08:00" to "20261112T080000" (a local DATE-TIME for a TZID). */
export function formatLocal(dayKey: string, hhmm: string): string {
  return `${dayKey.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;
}

/** A UTC DATE-TIME, "20261112T000000Z". */
export function formatUtc(date: Date): string {
  return (
    `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Folds every line and joins them with CRLF, ending with CRLF. */
export function serialize(lines: readonly string[]): string {
  return `${lines.flatMap(foldLine).join('\r\n')}\r\n`;
}
