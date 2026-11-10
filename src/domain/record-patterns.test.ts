import type { PeriodCell } from '@/data/record-types';

import {
  cellLabel,
  fillBuckets,
  gridCells,
  joinAnd,
  mostUnconfirmedText,
  NONE_UNCONFIRMED,
  trendDirection,
} from './record-patterns';

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const cell = (day: string, period: PeriodCell['period'], onTime: number, late: number, skipped: number, nc: number): PeriodCell => ({
  day,
  period,
  onTime,
  late,
  skipped,
  notConfirmed: nc,
});

describe('gridCells (D1: late counts as taken, skipped is not due)', () => {
  const grid = gridCells(
    [cell('2026-09-17', 'morning', 0, 1, 0, 1), cell('2026-09-14', 'evening', 1, 0, 1, 0)],
    WEEK,
  );

  it('has 21 cells, by day then part of day', () => {
    expect(grid).toHaveLength(21);
    expect(grid[0]).toMatchObject({ day: '2026-09-14', weekday: 0, period: 'morning', isEmpty: true });
  });

  it('late is taken, and a not-confirmed dose marks the cell', () => {
    const thu = grid.find((c) => c.day === '2026-09-17' && c.period === 'morning');
    expect(thu).toMatchObject({ taken: 1, due: 2, notConfirmed: 1, isMarked: true });
    expect(thu && cellLabel(thu)).toBe('Thursday morning: 1 of 2 taken, 1 not confirmed');
  });

  it('a skip is not due', () => {
    const mon = grid.find((c) => c.day === '2026-09-14' && c.period === 'evening');
    expect(mon).toMatchObject({ taken: 1, due: 1, isMarked: false });
    expect(mon && cellLabel(mon)).toBe('Monday evening: 1 of 1 taken');
    expect(cellLabel(grid[0])).toBe('Monday morning: no doses due');
  });
});

describe('mostUnconfirmedText', () => {
  it('says when nothing was left unconfirmed', () => {
    expect(mostUnconfirmedText([])).toBe(NONE_UNCONFIRMED);
    expect(mostUnconfirmedText([cell('2026-09-14', 'morning', 2, 0, 0, 0)])).toBe(NONE_UNCONFIRMED);
  });

  it('names a single slot', () => {
    expect(mostUnconfirmedText([cell('2026-09-17', 'morning', 1, 0, 0, 1)])).toBe(
      'Most unconfirmed doses: Thursday morning.',
    );
  });

  it('groups ties across parts of the day (159)', () => {
    const cells = [
      cell('2026-09-17', 'morning', 1, 0, 0, 1),
      cell('2026-09-19', 'evening', 1, 0, 0, 1),
      cell('2026-09-20', 'evening', 1, 0, 0, 1),
      cell('2026-09-18', 'afternoon', 2, 0, 0, 0),
    ];
    expect(mostUnconfirmedText(cells)).toBe(
      'Most unconfirmed doses: Saturday and Sunday evenings, and Thursday morning.',
    );
  });

  it('adds up the same weekday across weeks and keeps only the highest', () => {
    const cells = [
      cell('2026-09-17', 'evening', 0, 0, 0, 1),
      cell('2026-09-24', 'evening', 0, 0, 0, 1),
      cell('2026-09-19', 'morning', 0, 0, 0, 1),
    ];
    expect(mostUnconfirmedText(cells)).toBe('Most unconfirmed doses: Thursday evening.');
  });

  it('joins words', () => {
    expect(joinAnd(['a'])).toBe('a');
    expect(joinAnd(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('trendDirection', () => {
  const p = (onTime: number, nc: number) => ({ onTime, late: 0, skipped: 0, notConfirmed: nc });
  it('rising, falling, steady', () => {
    expect(trendDirection([p(78, 22), p(84, 16), p(87, 13)])).toBe('rising');
    expect(trendDirection([p(90, 10), p(86, 14), p(80, 20)])).toBe('falling');
    expect(trendDirection([p(86, 14), p(88, 12)])).toBe('steady');
  });
  it('needs two buckets with doses due; empty buckets are skipped', () => {
    expect(trendDirection([p(1, 0)])).toBe('notEnough');
    expect(trendDirection([p(0, 0), p(1, 0), p(0, 0)])).toBe('notEnough');
    expect(trendDirection([p(1, 1), p(0, 0), p(1, 0)])).toBe('rising');
  });
});

describe('fillBuckets', () => {
  it('fills missing months with zeros', () => {
    const filled = fillBuckets(
      [{ start: '2026-09-01', onTime: 3, late: 0, skipped: 0, notConfirmed: 1 }],
      { from: '2026-07-01', to: '2026-09-30' },
      'month',
    );
    expect(filled.map((b) => [b.start, b.onTime])).toEqual([
      ['2026-07-01', 0],
      ['2026-08-01', 0],
      ['2026-09-01', 3],
    ]);
  });

  it('fills weeks from the Monday of the start', () => {
    const filled = fillBuckets([], { from: '2026-09-16', to: '2026-09-30' }, 'week');
    expect(filled.map((b) => b.start)).toEqual(['2026-09-14', '2026-09-21', '2026-09-28']);
  });
});
