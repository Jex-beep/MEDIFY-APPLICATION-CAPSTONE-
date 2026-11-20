import { lastCompleteWeek, type DayRange } from '@/domain/record-range';
import { toDayKey } from '@/lib/dates';

import type { MissedReport } from '../missed-report-types';
import type { DayKey } from '../types';

/** The server compiles last week's report from 08:00 on Monday, owner-local (it-14 C93). */
export const MOCK_REPORT_HOUR = 8;
const MONDAY = 1;

interface Compiled {
  compiledCount: number;
  readAt: Date | null;
}

/**
 * The mock's weekly missed-dose reports (it-14 D1, D4), held in memory for the session. A week
 * is "compiled" the first time it is asked for after Monday 08:00, with the count at that moment;
 * the report then shows the live count and is none at zero, as my_missed_report() does.
 */
export class MockMissedReports {
  private compiled: ReadonlyMap<DayKey, Compiled> = new Map();

  /** `countMissed` gives the not-confirmed doses of a week, worked out now. */
  current(now: Date, countMissed: (week: DayRange) => number): MissedReport | null {
    if (now.getDay() === MONDAY && now.getHours() < MOCK_REPORT_HOUR) return null;
    const week = lastCompleteWeek(toDayKey(now));
    const live = countMissed(week);
    const entry = this.compiled.get(week.from) ?? this.compile(week.from, live);
    if (live === 0) return null;
    return { weekStart: week.from, weekEnd: week.to, compiledCount: entry.compiledCount, missedCount: live, readAt: entry.readAt };
  }

  /** Read once; a week with no report, or one already read, is left as it is. */
  markRead(weekStart: DayKey, now: Date): void {
    const entry = this.compiled.get(weekStart);
    if (!entry || entry.readAt !== null) return;
    this.compiled = new Map(this.compiled).set(weekStart, { ...entry, readAt: now });
  }

  private compile(weekStart: DayKey, count: number): Compiled {
    const entry: Compiled = { compiledCount: count, readAt: null };
    this.compiled = new Map(this.compiled).set(weekStart, entry);
    return entry;
  }
}
