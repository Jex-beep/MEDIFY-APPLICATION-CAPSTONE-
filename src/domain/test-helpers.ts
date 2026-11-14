// Test-only builders for Record (excluded from coverage).
import type { DoseOutcome, HistoryOutcome, HistoryRow, RecordContext, RecordSummary } from '@/data/record-types';
import type { DayKey } from '@/data/types';

let seq = 0;

/** A decided dose on `day` at `time`. */
export function historyRow(over: Partial<HistoryRow> & { day: DayKey; outcome: HistoryOutcome }): HistoryRow {
  seq += 1;
  const time = over.localTime ?? '08:00';
  const hour = Number(time.slice(0, 2));
  return {
    id: `row-${String(seq).padStart(4, '0')}`,
    medicationId: 'met',
    medicationName: 'Metformin',
    dosage: '500 mg',
    form: 'tablet',
    localTime: time,
    window: null,
    period: hour < 11 ? 'morning' : hour < 17 ? 'afternoon' : 'evening',
    confirmedDay: over.outcome === 'onTime' || over.outcome === 'late' ? over.day : null,
    confirmedTime: over.outcome === 'onTime' ? '08:03' : over.outcome === 'late' ? '09:10' : null,
    skippedTime: over.outcome === 'skipped' ? '08:02' : null,
    withdrawnTime: null,
    ...over,
  };
}

const WEEK = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-19', '2026-09-20'];

/**
 * The 157 week (14-20 Sep 2026): Metformin 13 / 1 / 0 / 1 and Amlodipine 6 / 0 / 1 / 1.
 * Not confirmed: Metformin Thu 17 Sep 8:00 pm, Amlodipine Sat 19 Sep 9:00 am.
 */
export function week157(): HistoryRow[] {
  const met = (day: string, time: string, outcome: DoseOutcome) =>
    historyRow({ day, localTime: time, outcome, medicationId: 'met', medicationName: 'Metformin', dosage: '500 mg' });
  const aml = (day: string, time: string, outcome: DoseOutcome) =>
    historyRow({ day, localTime: time, outcome, medicationId: 'aml', medicationName: 'Amlodipine', dosage: '5 mg' });
  const metformin = [
    ...WEEK.flatMap((day) => [
      met(day, '08:00', 'onTime'),
      met(day, '20:00', day === '2026-09-17' ? 'notConfirmed' : day === '2026-09-16' ? 'late' : 'onTime'),
    ]),
    met('2026-09-14', '13:00', 'onTime'),
  ];
  const amlodipine = [
    ...WEEK.map((day) =>
      aml(day, '09:00', day === '2026-09-19' ? 'notConfirmed' : day === '2026-09-20' ? 'skipped' : 'onTime'),
    ),
    aml('2026-09-14', '21:00', 'onTime'),
  ];
  return [...metformin, ...amlodipine];
}

export const CONTEXT: RecordContext = {
  displayName: 'Rosa',
  timezone: 'Asia/Manila',
  localToday: '2026-09-21',
  earliestDay: '2026-08-01',
  medicines: [
    { id: 'aml', name: 'Amlodipine', dosage: '5 mg', isStopped: false },
    { id: 'met', name: 'Metformin', dosage: '500 mg', isStopped: false },
  ],
};

export function summary157(): RecordSummary {
  return {
    from: '2026-09-14',
    to: '2026-09-20',
    generatedLocal: '2026-09-21T08:15',
    totals: { onTime: 19, late: 1, skipped: 1, notConfirmed: 2 },
    byMedicine: [
      { medicationId: 'aml', name: 'Amlodipine', dosage: '5 mg', onTime: 6, late: 0, skipped: 1, notConfirmed: 1 },
      { medicationId: 'met', name: 'Metformin', dosage: '500 mg', onTime: 13, late: 1, skipped: 0, notConfirmed: 1 },
    ],
    cells: [
      { day: '2026-09-17', period: 'evening', onTime: 0, late: 0, skipped: 0, notConfirmed: 1 },
      { day: '2026-09-19', period: 'morning', onTime: 0, late: 0, skipped: 0, notConfirmed: 1 },
    ],
  };
}
