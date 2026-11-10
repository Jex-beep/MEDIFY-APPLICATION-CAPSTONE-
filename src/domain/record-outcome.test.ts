import type { DoseCardState } from '@/data/types';

import {
  addCounts,
  countOutcomes,
  dueCount,
  onTimePercent,
  outcomeFromCardState,
  takenCount,
  ZERO_COUNTS,
} from './record-outcome';

describe('outcomeFromCardState (D1, the same cases as record_verification R1)', () => {
  const table: readonly (readonly [DoseCardState, string | null])[] = [
    ['confirmed', 'onTime'],
    ['loggedRecently', 'onTime'],
    ['confirmedLate', 'late'],
    ['skipped', 'skipped'],
    ['notConfirmed', 'notConfirmed'], // missed, past grace, or withdrawn past its late deadline
    ['notYetOpen', null], // before it opens, or tomorrow
    ['due', null], // inside grace, or withdrawn before its late deadline
    ['guardBlocked', null],
  ];
  it.each(table)('%s counts as %s', (state, outcome) => {
    expect(outcomeFromCardState(state)).toBe(outcome);
  });
});

describe('onTimePercent', () => {
  const pct = (onTime: number, late: number, skipped: number, notConfirmed: number) =>
    onTimePercent({ onTime, late, skipped, notConfirmed });

  it('matches the mockup arithmetic', () => {
    expect(pct(13, 1, 0, 1)).toBe(87);
    expect(pct(6, 0, 1, 1)).toBe(86); // the skip is left out
    expect(pct(19, 1, 1, 2)).toBe(86);
  });

  it('is null when nothing was due, even with skips', () => {
    expect(pct(0, 0, 0, 0)).toBeNull();
    expect(pct(0, 0, 3, 0)).toBeNull();
  });

  it('rounds half up', () => {
    expect(pct(1, 0, 0, 7)).toBe(13); // 12.5
    expect(pct(7, 1, 0, 0)).toBe(88); // 87.5
    expect(pct(1, 2, 0, 0)).toBe(33);
    expect(pct(2, 1, 0, 0)).toBe(67);
  });
});

describe('counts', () => {
  it('counts outcomes without changing the zero counts', () => {
    const c = countOutcomes(['onTime', 'onTime', 'late', 'skipped', 'notConfirmed']);
    expect(c).toEqual({ onTime: 2, late: 1, skipped: 1, notConfirmed: 1 });
    expect(ZERO_COUNTS).toEqual({ onTime: 0, late: 0, skipped: 0, notConfirmed: 0 });
    expect(dueCount(c)).toBe(4);
    expect(takenCount(c)).toBe(3);
    expect(addCounts(c, c)).toEqual({ onTime: 4, late: 2, skipped: 2, notConfirmed: 2 });
  });
});
