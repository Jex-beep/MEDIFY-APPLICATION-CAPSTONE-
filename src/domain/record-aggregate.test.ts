import type { HistoryQuery } from '@/data/record-types';

import { queryHistory, summarize, trendBuckets } from './record-aggregate';
import { onTimePercent } from './record-outcome';
import { historyRow, week157 } from './test-helpers';

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const query = (over: Partial<HistoryQuery> = {}): HistoryQuery => ({
  ...WEEK,
  sort: 'dateDesc',
  offset: 0,
  limit: 100,
  ...over,
});

describe('as-needed intakes (it-9 D6)', () => {
  const intake = historyRow({ id: 'prn', medicationId: 'para', medicationName: 'Paracetamol', day: '2026-09-16', localTime: '14:05', outcome: 'asNeeded' });
  const rows = [...week157(), intake];

  it('are never counted by a summary or a trend, whatever the caller passes', () => {
    expect(summarize(rows, WEEK, 'x')).toEqual(summarize(week157(), WEEK, 'x'));
    expect(trendBuckets(rows, WEEK, 'week')).toEqual(trendBuckets(week157(), WEEK, 'week'));
  });

  it('are listed by History, filtered by their own status, and sorted last by status', () => {
    expect(queryHistory(rows, query()).total).toBe(week157().length + 1);
    expect(queryHistory(rows, query({ outcome: 'asNeeded' })).rows.map((r) => r.id)).toEqual(['prn']);
    expect(queryHistory(rows, query({ sort: 'status' })).rows.at(-1)?.id).toBe('prn');
  });
});

describe('summarize (157 fixture)', () => {
  const rows = week157();
  const s = summarize(rows, WEEK, '2026-09-21T08:15', (id) => (id === 'met' ? '500 mg' : undefined));

  it('totals and the on-time percentage', () => {
    expect(s.totals).toEqual({ onTime: 19, late: 1, skipped: 1, notConfirmed: 2 });
    expect(onTimePercent(s.totals)).toBe(86);
    expect(s.generatedLocal).toBe('2026-09-21T08:15');
  });

  it('per medicine, by name', () => {
    expect(s.byMedicine.map((m) => [m.name, m.onTime, m.late, m.skipped, m.notConfirmed])).toEqual([
      ['Amlodipine', 6, 0, 1, 1],
      ['Metformin', 13, 1, 0, 1],
    ]);
    expect(s.byMedicine.map(onTimePercent)).toEqual([86, 87]);
  });

  it('cells by day then part of day', () => {
    expect(s.cells.slice(0, 3).map((c) => `${c.day} ${c.period}`)).toEqual([
      '2026-09-14 morning',
      '2026-09-14 afternoon',
      '2026-09-14 evening',
    ]);
    const thursdayEvening = s.cells.find((c) => c.day === '2026-09-17' && c.period === 'evening');
    expect(thursdayEvening?.notConfirmed).toBe(1);
  });

  it('leaves out rows outside the range', () => {
    const outside = historyRow({ day: '2026-09-21', outcome: 'notConfirmed' });
    expect(summarize([...rows, outside], WEEK, 'x').totals.notConfirmed).toBe(2);
  });
});

describe('queryHistory', () => {
  const rows = week157();

  it('filters by medicine and outcome, with the total', () => {
    expect(queryHistory(rows, query({ medicationId: 'aml' })).total).toBe(8);
    expect(queryHistory(rows, query({ outcome: 'notConfirmed' })).total).toBe(2);
    expect(queryHistory(rows, query({ medicationId: 'met', outcome: 'late' })).total).toBe(1);
  });

  it('searches case-insensitively and literally', () => {
    expect(queryHistory(rows, query({ search: ' MET ' })).total).toBe(15);
    expect(queryHistory(rows, query({ search: '%' })).total).toBe(0);
    expect(queryHistory(rows, query({ search: '' })).total).toBe(23);
  });

  it('sorts each way', () => {
    const first = (sort: HistoryQuery['sort']) => queryHistory(rows, query({ sort, limit: 3 })).rows;
    expect(first('dateDesc').map((r) => `${r.day} ${r.localTime}`)).toEqual([
      '2026-09-20 20:00',
      '2026-09-20 09:00',
      '2026-09-20 08:00',
    ]);
    expect(first('dateAsc').map((r) => r.localTime)).toEqual(['08:00', '09:00', '13:00']);
    expect(first('medicine').map((r) => `${r.medicationName} ${r.day}`)).toEqual([
      'Amlodipine 2026-09-20',
      'Amlodipine 2026-09-19',
      'Amlodipine 2026-09-18',
    ]);
    expect(first('status').map((r) => r.outcome)).toEqual(['notConfirmed', 'notConfirmed', 'late']);
  });

  it('pages without overlap', () => {
    const a = queryHistory(rows, query({ limit: 10, offset: 0 }));
    const b = queryHistory(rows, query({ limit: 10, offset: 10 }));
    const c = queryHistory(rows, query({ limit: 10, offset: 20 }));
    expect([a.total, b.total, c.total]).toEqual([23, 23, 23]);
    const ids = [...a.rows, ...b.rows, ...c.rows].map((r) => r.id);
    expect(new Set(ids).size).toBe(23);
    expect(c.rows).toHaveLength(3);
  });
});

describe('trendBuckets', () => {
  const rows = [
    historyRow({ day: '2026-07-10', outcome: 'onTime' }),
    historyRow({ day: '2026-07-20', outcome: 'notConfirmed' }),
    historyRow({ day: '2026-09-15', outcome: 'onTime' }),
    historyRow({ day: '2026-09-15', outcome: 'late', medicationId: 'aml', medicationName: 'Amlodipine' }),
  ];

  it('month buckets per medicine, only where there is data', () => {
    const t = trendBuckets(rows, { from: '2026-07-01', to: '2026-09-30' }, 'month');
    expect(t.map((s) => s.name)).toEqual(['Amlodipine', 'Metformin']);
    expect(t[1].points.map((p) => [p.start, p.onTime, p.notConfirmed])).toEqual([
      ['2026-07-01', 1, 1],
      ['2026-09-01', 1, 0],
    ]);
  });

  it('week buckets start on Monday', () => {
    const t = trendBuckets(rows, { from: '2026-07-06', to: '2026-07-26' }, 'week');
    expect(t[0].points.map((p) => p.start)).toEqual(['2026-07-06', '2026-07-20']);
  });
});
