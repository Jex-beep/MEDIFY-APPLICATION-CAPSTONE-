/**
 * Text for the downloaded PDF. It uses the built-in Helvetica fonts, which only know the
 * WinAnsi (Windows-1252) characters, so every string is mapped onto that set before it is
 * measured or drawn: close matches where there is one, "?" where there is none.
 */

/** The 27 characters Windows-1252 adds in 0x80-0x9F. */
const CP1252_EXTRAS = [
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d,
  0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e,
  0x0178,
] as const;

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** Every code point the PDF fonts can draw. */
export const WINANSI: ReadonlySet<number> = new Set([...range(0x20, 0x7e), ...range(0xa0, 0xff), ...CP1252_EXTRAS]);

const SPACES = new Set([0x00a0, 0x202f, 0x2007, 0x2009]);
const HYPHENS = new Set([0x2010, 0x2011, 0x2212]);
const ZWJ = 0x200d;
const UNKNOWN = '?';

function isControl(cp: number): boolean {
  return cp < 0x20 || (cp >= 0x7f && cp <= 0x9f);
}

function isDropped(cp: number): boolean {
  return cp === ZWJ || (cp >= 0xfe00 && cp <= 0xfe0f) || cp > 0xffff || (cp >= 0x0300 && cp <= 0x036f);
}

function normalized(s: string, form: 'NFC' | 'NFD'): string {
  try {
    return s.normalize(form);
  } catch {
    return s;
  }
}

/** "ā" to "a", "ğ" to "g"; null when the base letter is not drawable either. */
function withoutMarks(ch: string): string | null {
  const base = normalized(ch, 'NFD').replace(/[̀-ͯ]/g, '');
  if (base === '' || base === ch) return null;
  return [...base].every((c) => WINANSI.has(c.codePointAt(0) ?? 0)) ? base : null;
}

function mapChar(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0;
  if (isControl(cp) || SPACES.has(cp)) return ' ';
  if (HYPHENS.has(cp)) return '-';
  if (isDropped(cp)) return '';
  if (WINANSI.has(cp)) return ch;
  return withoutMarks(ch) ?? UNKNOWN;
}

/** Any string to one the PDF fonts can draw (ñ, é, –, ’ and “ ” stay as they are). */
export function toPdfText(s: string): string {
  return [...normalized(s, 'NFC')].map(mapChar).join('').replace(/ {2,}/g, ' ');
}
