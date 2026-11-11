import { isValidDayKey } from '@/lib/dates';

import { rangeFileSegment, type DayRange } from './record-range';

/**
 * Unique, name-bearing PDF file names (extra D-B):
 * `Medify-record-{Name}-{range}-{YYYYMMDD}-{HHMMSS}.pdf`, ASCII letters, digits and "-" only.
 */

/** The longest name part, in characters. */
export const MAX_NAME_SLUG = 40;

/** The server's stand-in when an account has no display name. */
const PLACEHOLDER_NAME = 'medify user';

const LETTER_MAP: Readonly<Record<string, string>> = {
  ß: 'ss', æ: 'ae', Æ: 'Ae', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'Oe', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', Þ: 'Th',
};

function withoutMarks(s: string): string {
  let decomposed = s;
  try {
    decomposed = s.normalize('NFD');
  } catch {
    // Keep the input: anything left over is dropped below.
  }
  return decomposed.replace(/[̀-ͯ]/g, '');
}

/**
 * "José Peña" to "Jose-Pena". Null when nothing usable is left. Digits are dropped too, so a
 * phone number typed as a name never reaches a file name.
 */
export function nameSlug(displayName: string): string | null {
  const trimmed = displayName.trim();
  if (trimmed === '' || trimmed.toLowerCase() === PLACEHOLDER_NAME) return null;
  const mapped = [...trimmed].map((ch) => LETTER_MAP[ch] ?? ch).join('');
  const words = withoutMarks(mapped)
    .replace(/['’‘`]/g, '')
    .split(/[^A-Za-z]+/)
    .filter((w) => w !== '');
  if (words.length === 0) return null;
  if (words[0].length > MAX_NAME_SLUG) return words[0].slice(0, MAX_NAME_SLUG);
  let slug = words[0];
  for (const word of words.slice(1)) {
    if (slug.length + 1 + word.length > MAX_NAME_SLUG) break;
    slug = `${slug}-${word}`;
  }
  return slug;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** "2026-11-11T03:05" and 12 seconds to "20261111-030512"; the device clock when malformed. */
export function timestampSegment(generatedLocal: string, seconds: number, fallbackNow: Date): string {
  const ss = pad(Math.min(59, Math.max(0, Math.trunc(seconds) || 0)));
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(generatedLocal);
  if (match && isValidDayKey(`${match[1]}-${match[2]}-${match[3]}`) && Number(match[4]) < 24 && Number(match[5]) < 60) {
    return `${match[1]}${match[2]}${match[3]}-${match[4]}${match[5]}${ss}`;
  }
  const d = fallbackNow;
  return `${pad(d.getFullYear(), 4)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export interface FileNameInput {
  range: DayRange;
  displayName: string;
  /** The owner-local minute the summary was made, "yyyy-mm-ddTHH:mm" (C41). */
  generatedLocal: string;
  /** Seconds of the minute, from the device clock. */
  seconds: number;
  fallbackNow: Date;
}

export function recordFileName(input: FileNameInput): string {
  const slug = nameSlug(input.displayName);
  const stamp = timestampSegment(input.generatedLocal, input.seconds, input.fallbackNow);
  return `Medify-record-${slug === null ? '' : `${slug}-`}${rangeFileSegment(input.range)}-${stamp}.pdf`;
}
