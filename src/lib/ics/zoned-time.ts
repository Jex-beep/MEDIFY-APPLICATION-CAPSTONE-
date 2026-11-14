/**
 * Wall-clock time in an IANA timezone, with Intl only (it-8 D1). `timeZoneName: 'longOffset'`
 * is avoided on purpose: Hermes support is uncertain. Offsets come from formatToParts.
 */

const MINUTE_MS = 60_000;
const SAFE_ZONE = /^[A-Za-z0-9_+\-/]+$/;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export interface ZonedParts {
  /** "yyyy-mm-dd" */
  dayKey: string;
  /** "HH:mm" */
  hhmm: string;
  seconds: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  formatters.set(timeZone, made);
  return made;
}

/** A known IANA zone whose name is safe as an unquoted iCalendar parameter. */
export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || !SAFE_ZONE.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Thrown when the account has a timezone this engine cannot use; never guess another one. */
export class UnsupportedTimeZoneError extends Error {
  constructor(timeZone: string) {
    super(`Timezone not supported here: ${timeZone}`);
    this.name = 'UnsupportedTimeZoneError';
  }
}

/**
 * The account's zone. Only when the account has none does it fall back to the device zone,
 * then UTC. A zone the account has but this engine rejects throws: pinning doses to another
 * zone would put every reminder at the wrong time (it-8 Risks).
 */
export function resolveTimeZone(preferred: string | null | undefined): string {
  const hasPreferred = typeof preferred === 'string' && preferred.trim() !== '';
  if (hasPreferred && isValidTimeZone(preferred)) return preferred;
  let device: string | undefined;
  try {
    device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    device = undefined;
  }
  if (hasPreferred) {
    if (device === preferred && isValidTimeZone(device)) return device;
    throw new UnsupportedTimeZoneError(preferred);
  }
  return isValidTimeZone(device) ? device : 'UTC';
}

interface NumericParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function numericParts(instant: Date, timeZone: string): NumericParts {
  const found: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(instant)) {
    if (part.type !== 'literal') found[part.type] = Number(part.value);
  }
  return {
    year: found.year,
    month: found.month,
    day: found.day,
    // Some engines write midnight as "24" even with h23.
    hour: found.hour === 24 ? 0 : found.hour,
    minute: found.minute,
    second: found.second,
  };
}

/** The wall-clock day, minute and second of `instant` in `timeZone`. */
export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const p = numericParts(instant, timeZone);
  return {
    dayKey: `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`,
    hhmm: `${pad(p.hour)}:${pad(p.minute)}`,
    seconds: p.second,
  };
}

/** Minutes the zone is ahead of UTC at `instant` (Manila: 480). */
export function offsetMinutesAt(instant: Date, timeZone: string): number {
  const p = numericParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const whole = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((asUtc - whole) / MINUTE_MS);
}

/**
 * The instant a wall-clock time happens in `timeZone`. A time skipped by a spring-forward gap
 * resolves to the instant of the same clock reading in the earlier offset (02:30 in New York on
 * the spring-forward day is 07:30Z, shown there as 03:30). A repeated time takes the first.
 */
export function zonedToUtc(dayKey: string, hhmmss: string, timeZone: string): Date {
  const [y, mo, d] = dayKey.split('-').map(Number);
  const [h, mi, s] = hhmmss.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  const first = wall - offsetMinutesAt(new Date(wall), timeZone) * MINUTE_MS;
  const second = wall - offsetMinutesAt(new Date(first), timeZone) * MINUTE_MS;
  if (second === first) return new Date(first);
  // Near a change the two guesses differ: take whichever reads back as the wall time, earliest.
  const reads = (t: number) => {
    const p = zonedParts(new Date(t), timeZone);
    return p.dayKey === dayKey && `${p.hhmm}:${pad(p.seconds)}` === normalise(hhmmss);
  };
  const candidates = [first, second].filter(reads).sort((a, b) => a - b);
  return new Date(candidates[0] ?? Math.max(first, second));
}

function normalise(hhmmss: string): string {
  const [h, mi, s] = hhmmss.split(':').map(Number);
  return `${pad(h)}:${pad(mi)}:${pad(s || 0)}`;
}
