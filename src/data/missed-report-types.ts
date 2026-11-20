import type { DayKey } from './types';

/**
 * The weekly missed-dose report (it-14, FR-39i): the person's own last complete Monday-to-Sunday
 * week. `missedCount` is worked out when read (C96); `compiledCount` is what the weekly push said.
 * The list itself is never stored: Missed doses derives it from the dose record.
 */
export interface MissedReport {
  weekStart: DayKey;
  weekEnd: DayKey;
  compiledCount: number;
  missedCount: number;
  readAt: Date | null;
}
