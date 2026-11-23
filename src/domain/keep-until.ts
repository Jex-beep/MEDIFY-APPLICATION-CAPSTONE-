import { isValidDayKey } from '@/lib/dates';

/**
 * The day after which a deactivated account may be permanently deleted (it-16 D9; FR-05a). It
 * comes from the database as a calendar day in the account's time zone ("yyyy-mm-dd") and is
 * shown exactly as the 30-day warning text shows it (server/src/purgeWarningCopy.js). It is
 * never turned into a Date, so the device's time zone can never move it by a day.
 */
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/** The day as given, when it is a real "yyyy-mm-dd" calendar day; otherwise null. */
export function keepUntilFrom(value: unknown): string | null {
  return isValidDayKey(value) ? value : null;
}

/** "2027-12-14" -> "14 December 2027". Throws on anything else. */
export function formatKeepUntil(day: string): string {
  if (!isValidDayKey(day)) throw new Error('Expected a day as yyyy-mm-dd.');
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
}
