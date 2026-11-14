import { zonedParts } from '@/lib/ics/zoned-time';

import { nameSlug } from './record-file-name';

/**
 * `Medify-schedule-{Name}-{YYYYMMDD}-{HHMMSS}.ics` (it-8 D5), stamped in the account's
 * timezone. ASCII letters, digits and "-" only; no name part when nothing usable is left.
 */
export function scheduleFileName(displayName: string, now: Date, timeZone: string): string {
  const { dayKey, hhmm, seconds } = zonedParts(now, timeZone);
  const stamp = `${dayKey.replace(/-/g, '')}-${hhmm.replace(':', '')}${String(seconds).padStart(2, '0')}`;
  const slug = nameSlug(displayName);
  return `Medify-schedule-${slug === null ? '' : `${slug}-`}${stamp}.ics`;
}
