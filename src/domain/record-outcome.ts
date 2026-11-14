import type { DoseHistoryRow, DoseOutcome, HistoryRow, OutcomeCounts } from '@/data/record-types';
import type { DoseCardState } from '@/data/types';

/**
 * What a dose card counts as on Record (D1), the client mirror of SQL dose_outcome().
 * Anything not yet decided (not open, due, guard-blocked, or withdrawn and still confirmable)
 * is null: it is never counted.
 */
export function outcomeFromCardState(state: DoseCardState): DoseOutcome | null {
  switch (state) {
    case 'loggedRecently':
    case 'confirmed':
      return 'onTime';
    case 'confirmedLate':
      return 'late';
    case 'skipped':
      return 'skipped';
    case 'notConfirmed':
      return 'notConfirmed';
    default:
      return null;
  }
}

/**
 * Whether a History row is a scheduled dose. As-needed intakes are History rows too (it-9 D6),
 * but they have no due time: nothing that counts doses may include one.
 */
export function isDoseRow(row: HistoryRow): row is DoseHistoryRow {
  return row.outcome !== 'asNeeded';
}

export const ZERO_COUNTS: OutcomeCounts = { onTime: 0, late: 0, skipped: 0, notConfirmed: 0 };

export function addCounts(a: OutcomeCounts, b: OutcomeCounts): OutcomeCounts {
  return {
    onTime: a.onTime + b.onTime,
    late: a.late + b.late,
    skipped: a.skipped + b.skipped,
    notConfirmed: a.notConfirmed + b.notConfirmed,
  };
}

export function countOutcomes(outcomes: readonly DoseOutcome[]): OutcomeCounts {
  return outcomes.reduce<OutcomeCounts>((acc, o) => ({ ...acc, [o]: acc[o] + 1 }), ZERO_COUNTS);
}

/** Doses that were due: taken on time, late, or not confirmed. Skips are left out (D1). */
export function dueCount(c: OutcomeCounts): number {
  return c.onTime + c.late + c.notConfirmed;
}

/** Taken at all (on time or late): the patterns grid numerator (D1). */
export function takenCount(c: OutcomeCounts): number {
  return c.onTime + c.late;
}

/** round-half-up(100 × on time / due), or null when nothing was due. Integer maths only. */
export function onTimePercent(c: OutcomeCounts): number | null {
  const due = dueCount(c);
  if (due === 0) return null;
  return Math.floor((200 * c.onTime + due) / (2 * due));
}
