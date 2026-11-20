import {
  contextFromRow,
  historyPageFromRow,
  historyRowFrom,
  missedReportFromRow,
  summaryFromRow,
  trendFromRow,
} from './record-row-mapper';
import { MED_ID, missedReportRow, recordContextRow, recordHistoryRow, recordSummaryRow } from './test-helpers';

describe('record row mappers (never trusted)', () => {
  it('maps a valid context, summary, history page and trend', () => {
    expect(contextFromRow(recordContextRow())).toEqual({
      displayName: 'Rosa',
      timezone: 'Asia/Manila',
      localToday: '2026-09-21',
      earliestDay: '2026-08-01',
      medicines: [{ id: MED_ID, name: 'Metformin', dosage: '500 mg', isStopped: false }],
    });
    expect(contextFromRow(recordContextRow({ earliest_day: null, display_name: '' }))?.earliestDay).toBeNull();

    const s = summaryFromRow(recordSummaryRow());
    expect(s?.totals).toEqual({ onTime: 13, late: 1, skipped: 0, notConfirmed: 1 });
    expect(s?.byMedicine[0]).toMatchObject({ medicationId: MED_ID, name: 'Metformin', onTime: 13 });
    expect(s?.cells[0]).toEqual({ day: '2026-09-17', period: 'evening', onTime: 0, late: 0, skipped: 0, notConfirmed: 1 });
    expect(s?.generatedLocal).toBe('2026-09-21T08:15');

    expect(historyPageFromRow({ total: 1, rows: [recordHistoryRow()] })?.rows[0]).toEqual({
      id: expect.any(String),
      medicationId: MED_ID,
      medicationName: 'Metformin',
      dosage: '500 mg',
      form: 'tablet',
      day: '2026-09-19',
      localTime: '20:00',
      window: null,
      period: 'evening',
      outcome: 'onTime',
      confirmedDay: '2026-09-19',
      confirmedTime: '20:03',
      skippedTime: null,
      withdrawnTime: null,
    });
    expect(trendFromRow([{ medication_id: MED_ID, name: 'M', points: [{ start: '2026-09-01', on_time: 1, late: 0, skipped: 0, not_confirmed: 0 }] }])).toHaveLength(1);
    expect(trendFromRow([])).toEqual([]);
  });

  it('maps an as-needed intake in History (it-9 D6)', () => {
    const row = historyRowFrom(
      recordHistoryRow({ outcome: 'as_needed', local_time: '14:05', period: 'afternoon', confirmed_local_time: '14:05' }),
    );
    expect(row).toMatchObject({ outcome: 'asNeeded', localTime: '14:05', confirmedTime: '14:05', window: null });
  });

  it('maps every outcome and a window dose', () => {
    const late = historyRowFrom(recordHistoryRow({ outcome: 'late' }));
    const skipped = historyRowFrom(recordHistoryRow({ outcome: 'skipped', skipped_local_time: '20:02', confirmed_local_day: null, confirmed_local_time: null }));
    const nc = historyRowFrom(recordHistoryRow({ outcome: 'not_confirmed', withdrawn_local_time: '20:06' }));
    const w = historyRowFrom(recordHistoryRow({ schedule_kind: 'window', window_name: 'evening', form: null }));
    expect([late?.outcome, skipped?.outcome, nc?.outcome]).toEqual(['late', 'skipped', 'notConfirmed']);
    expect(nc?.withdrawnTime).toBe('20:06');
    expect(w?.window).toBe('evening');
    expect(w?.form).toBe('');
  });

  it.each([
    ['a bad day', { local_day: '2026-02-30' }],
    ['a bad time', { local_time: '25:00' }],
    ['a missing time', { local_time: null }],
    ['a bad confirmed time', { confirmed_local_time: '8pm' }],
    ['a bad confirmed day', { confirmed_local_day: '19 Sep' }],
    ['an unknown outcome', { outcome: 'missed' }],
    ['an unknown period', { period: 'night' }],
    ['an unknown window', { window_name: 'night' }],
    ['no id', { id: null }],
    ['a numeric form', { form: 3 }],
  ])('a history row with %s is rejected', (_, over) => {
    expect(historyRowFrom(recordHistoryRow(over))).toBeNull();
  });

  it('rejects bad pages, summaries, contexts and trends', () => {
    expect(historyPageFromRow({ total: -1, rows: [] })).toBeNull();
    expect(historyPageFromRow({ total: 1, rows: [recordHistoryRow({ outcome: 'x' })] })).toBeNull();
    expect(historyPageFromRow(null)).toBeNull();
    expect(summaryFromRow(recordSummaryRow({ totals: { on_time: 1.5, late: 0, skipped: 0, not_confirmed: 0 } }))).toBeNull();
    expect(summaryFromRow(recordSummaryRow({ generated_local: '2026-09-21 08:15' }))).toBeNull();
    expect(summaryFromRow(recordSummaryRow({ cells: [{ day: '2026-09-17', period: 'night', on_time: 0, late: 0, skipped: 0, not_confirmed: 0 }] }))).toBeNull();
    expect(summaryFromRow(recordSummaryRow({ by_medicine: [{ name: 'x' }] }))).toBeNull();
    expect(summaryFromRow('nope')).toBeNull();
    expect(contextFromRow(recordContextRow({ local_today: 'today' }))).toBeNull();
    expect(contextFromRow(recordContextRow({ medicines: [{ id: MED_ID }] }))).toBeNull();
    expect(contextFromRow(recordContextRow({ earliest_day: 'x' }))).toBeNull();
    expect(contextFromRow([])).toBeNull();
    expect(trendFromRow([{ medication_id: MED_ID, name: 'M', points: [{ start: 'x' }] }])).toBeNull();
    expect(trendFromRow({})).toBeNull();
    expect(trendFromRow([3])).toBeNull();
  });
});

describe('missedReportFromRow (it-14 D4, never trusted)', () => {
  it('maps a report, unread or read', () => {
    expect(missedReportFromRow(missedReportRow())).toEqual({
      weekStart: '2026-09-14',
      weekEnd: '2026-09-20',
      compiledCount: 3,
      missedCount: 3,
      readAt: null,
    });
    const read = missedReportFromRow(missedReportRow({ read_at: '2026-09-21T01:05:00.123+00:00', missed_count: 2 }));
    expect(read?.readAt?.toISOString()).toBe('2026-09-21T01:05:00.123Z');
    expect(read?.missedCount).toBe(2);
    expect(missedReportFromRow(missedReportRow({ read_at: undefined }))?.readAt).toBeNull();
  });

  it('no report is null', () => {
    expect(missedReportFromRow(null)).toBeNull();
    expect(missedReportFromRow(undefined)).toBeNull();
  });

  it.each([
    ['a missing week', { week_start: undefined }],
    ['a bad week start', { week_start: '14 Sep' }],
    ['a week that is not a Monday', { week_start: '2026-09-15', week_end: '2026-09-21' }],
    ['a week end that is not the Sunday', { week_end: '2026-09-21' }],
    ['a bad week end', { week_end: 3 }],
    ['a negative count', { missed_count: -1 }],
    ['a fractional count', { compiled_count: 1.5 }],
    ['a count as text', { missed_count: '3' }],
    ['a bad read time', { read_at: 'yesterday' }],
    ['a numeric read time', { read_at: 5 }],
  ])('a report with %s is null, never a crash', (_, over) => {
    expect(missedReportFromRow(missedReportRow(over))).toBeNull();
  });

  it('anything that is not a row is null', () => {
    expect(missedReportFromRow([missedReportRow()])).toBeNull();
    expect(missedReportFromRow('report')).toBeNull();
  });
});
