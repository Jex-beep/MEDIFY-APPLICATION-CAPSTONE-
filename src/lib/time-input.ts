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
