import { buildReportModel, generatedText, HOW_TO_READ, REPORT_ROW_CAP, type ReportInput } from './record-report';
import { CONTEXT, historyRow, summary157 } from './test-helpers';

const FILE_NAME = 'Medify-record-Rosa-14-20-Sep-2026-20260921-081512.pdf';

const notConfirmed = [
  historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed' }),
  historyRow({ day: '2026-09-19', localTime: '09:00', outcome: 'notConfirmed', medicationName: 'Amlodipine' }),
];

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  context: CONTEXT,
  summary: summary157(),
  notConfirmed,
  notConfirmedTotal: 2,
  options: { includeNotConfirmed: true, includePeriods: true },
  fileName: FILE_NAME,
  ...over,
});

describe('buildReportModel (161)', () => {
  const m = buildReportModel(input());

  it('header, period and the big number', () => {
    expect(m.documentTitle).toBe('Medify-record-Rosa-14-20-Sep-2026-20260921-081512');
    expect(m.generated).toBe('Generated 21 Sep 2026, 8:15 am');
    expect(m.name).toBe('Rosa');
    expect(m.periodLabel).toBe('14 – 20 September 2026');
    expect(m.medicinesLabel).toBe('Amlodipine, Metformin');
    expect(m.percent).toBe('86%');
    expect(m.percentLine).toBe('Took 19 of 22 doses that were due on time');
  });

  it('the by-medicine table with a Total row', () => {
    expect(m.table.map((r) => [r.name, r.onTime, r.late, r.skipped, r.notConfirmed, r.percent])).toEqual([
      ['Amlodipine', 6, 0, 1, 1, '86%'],
      ['Metformin', 13, 1, 0, 1, '87%'],
    ]);
    expect(m.total).toMatchObject({ name: 'Total', onTime: 19, late: 1, skipped: 1, notConfirmed: 2, percent: '86%' });
    expect(m.bars.map((b) => b.percent)).toEqual(['86%', '87%']);
  });

  it('not-confirmed rows, the pattern line and the fixed texts', () => {
    expect(m.notConfirmed?.rows[0]).toEqual({ medicine: 'Metformin', day: 'Thu 17 Sep', time: '8:00 pm' });
    expect(m.notConfirmed?.moreText).toBeNull();
    expect(m.pattern).toBe('Most unconfirmed doses: Saturday morning, and Thursday evening.');
    expect(m.howToRead).toBe(HOW_TO_READ);
    expect(m.footer).toBe(
      'Prepared by Rosa with Medify for a consultation. This is not a medical record and was not reviewed by a clinician.',
    );
  });

  it('caps the list at 200 and says how many more', () => {
    const many = Array.from({ length: 250 }, () => historyRow({ day: '2026-09-17', outcome: 'notConfirmed' }));
    const capped = buildReportModel(input({ notConfirmed: many, notConfirmedTotal: 260 }));
    expect(capped.notConfirmed?.rows).toHaveLength(REPORT_ROW_CAP);
    expect(capped.notConfirmed?.moreText).toBe('and 60 more not shown');
  });

  it('a window dose, an empty range and a bad generated time', () => {
    const w = buildReportModel(input({ notConfirmed: [{ ...notConfirmed[0], window: 'evening' }] }));
    expect(w.notConfirmed?.rows[0].time).toBe('In the evening');
    const empty = buildReportModel(
      input({ summary: { ...summary157(), totals: { onTime: 0, late: 0, skipped: 0, notConfirmed: 0 }, byMedicine: [], cells: [] } }),
    );
    expect(empty.percent).toBe('–');
    expect(empty.percentLine).toBe('No doses were due in this period.');
    expect(empty.medicinesLabel).toBe('None');
    expect(generatedText('nonsense')).toBe('Generated just now');
    const unnamed = buildReportModel(input({ context: { ...CONTEXT, displayName: '  ' } }));
    expect(unnamed.name).toBeNull();
    expect(unnamed.footer).toBe(
      'Prepared with Medify for a consultation. This is not a medical record and was not reviewed by a clinician.',
    );
  });
});
