import { router } from 'expo-router';
import { useState } from 'react';

import type { MissedReport } from '@/data/missed-report-types';
import type { RecordRepository } from '@/data/repository';
import type { DayKey } from '@/data/types';

import { useRecordRead } from './use-record-read';

/** Where "See which ones" goes: Missed doses on the report's week. */
export function missedWeekHref(weekStart: DayKey) {
  return { pathname: '/record/missed', params: { week: weekStart } } as const;
}

/** The report while it is unread and something in it is still missed (it-14 C94, C96). */
export function visibleReport(report: MissedReport | null): MissedReport | null {
  return report && report.readAt === null && report.missedCount > 0 ? report : null;
}

/**
 * The person's own weekly missed-dose report for the Record card (it-14 D5). Reads on mount, on
 * focus and on every dose change (the count is live). A failed read shows no card: Missed doses
 * is still one tap away. Only ever used on the person's own Record, never a companion's view.
 */
export function useMissedReport(repo: RecordRepository) {
  const { state } = useRecordRead(repo, 'missed-report', () => repo.missedReport());
  const [openedWeek, setOpenedWeek] = useState<DayKey | null>(null);
  const loaded = visibleReport(state.status === 'ready' ? state.data : null);
  const report = loaded && loaded.weekStart !== openedWeek ? loaded : null;

  /** Marks the week read and opens it. A failed mark still opens it; Missed doses marks it again. */
  const open = () => {
    if (!report) return;
    setOpenedWeek(report.weekStart);
    repo.markMissedReportRead(report.weekStart).catch(() => undefined);
    router.push(missedWeekHref(report.weekStart));
  };

  return { report, open };
}
