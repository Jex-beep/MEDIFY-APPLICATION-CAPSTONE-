// Plain formatting helpers. `Intl` is avoided on purpose: Hermes ships a partial
// implementation on Android, so output would differ between platforms.

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Non-breaking space: keeps "7:30 am" and "500 mg" on one line. */
export const NBSP = '\u00A0';

/** "7:30 am", "12:00 pm", "12:05 am" (with a non-breaking space before am/pm). */
export function formatTime(d: Date): string {
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const suffix = hours < 12 ? 'am' : 'pm';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, '0')}${NBSP}${suffix}`;
}

/** Joins a number and its unit with a non-breaking space: "500 mg", "1000 IU". */
export function keepUnitTogether(value: string): string {
  return value.replace(/(\d) (?=\S)/g, `$1${NBSP}`);
}

/** "Tuesday, 16 September 2026". */
export function formatLongDate(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Minutes since midnight to a "6:00 am" label. */
export function formatMinutes(minutesOfDay: number): string {
  const d = new Date(2000, 0, 1, Math.floor(minutesOfDay / 60), minutesOfDay % 60);
  return formatTime(d);
}

export interface TimeRange {
  /** Minutes since midnight. */
  startMinutes: number;
  /** Minutes since midnight. */
  endMinutes: number;
}

/** "6:00 am to 11:00 am". */
export function formatWindow(period: TimeRange): string {
  return `${formatMinutes(period.startMinutes)} to ${formatMinutes(period.endMinutes)}`;
}

/** "yyyy-mm-dd" in local time. */
export function toDayKey(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}
