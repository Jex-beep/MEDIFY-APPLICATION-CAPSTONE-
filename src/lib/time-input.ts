// Parses what people type into a time field: "8", "8am", "8:30 pm", "8.30pm", "0830", "20:00".

import { formatMinutes } from './format';

const PATTERN = /^(\d{1,2})(?:[:.]?(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/;
const MINUTES_PER_HOUR = 60;
const HALF_DAY = 12;
const LAST_HOUR = 23;
const LAST_MINUTE = 59;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * "HH:mm" (24 h) for a typed time, or null when it is not a valid time.
 * With am/pm the hour must be 1–12 ("13pm" and "0am" are rejected); "12am" is midnight.
 */
export function parseTimeInput(text: string): string | null {
  const clean = text.trim().toLowerCase();
  // "0830" / "830": three or four digits without a separator.
  const compact = /^(\d{1,2})(\d{2})(\s*[ap]\.?m\.?)?$/.exec(clean);
  const match = compact ?? PATTERN.exec(clean);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  const suffix = match[3]?.replace(/[\s.]/g, '');
  if (minute > LAST_MINUTE) return null;
  if (suffix) {
    if (hour < 1 || hour > HALF_DAY) return null;
    const base = hour % HALF_DAY;
    return `${pad(suffix === 'pm' ? base + HALF_DAY : base)}:${pad(minute)}`;
  }
  if (hour > LAST_HOUR) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/** "HH:mm" → "8:00 am" (non-breaking space before am/pm). */
export function formatHHmm(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return formatMinutes(h * MINUTES_PER_HOUR + m);
}

/** A time as a 12-hour clock shows it (it-19 F6): the picker and the web fields use these. */
export interface ClockParts {
  /** 1 to 12 */
  hour12: number;
  /** 0 to 59 */
  minute: number;
  period: 'am' | 'pm';
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:mm" (24 h) → 12-hour parts; null when it is not a valid "HH:mm". */
export function toClockParts(hhmm: string): ClockParts | null {
  const match = HHMM.exec(hhmm);
  if (!match) return null;
  const hour = Number(match[1]);
  return {
    hour12: hour % HALF_DAY === 0 ? HALF_DAY : hour % HALF_DAY,
    minute: Number(match[2]),
    period: hour < HALF_DAY ? 'am' : 'pm',
  };
}

/** 12-hour parts → "HH:mm" (24 h); null when any part is out of range. */
export function fromClockParts({ hour12, minute, period }: ClockParts): string | null {
  if (!Number.isInteger(hour12) || hour12 < 1 || hour12 > HALF_DAY) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > LAST_MINUTE) return null;
  if (period !== 'am' && period !== 'pm') return null;
  const base = hour12 % HALF_DAY;
  return `${pad(period === 'pm' ? base + HALF_DAY : base)}:${pad(minute)}`;
}
