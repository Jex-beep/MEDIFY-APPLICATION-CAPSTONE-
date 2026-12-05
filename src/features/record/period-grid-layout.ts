// How the Patterns grid fits its card (it-19 D11, F9). Pure.

/** From this effective card width the grid is a table: period names beside seven day columns. */
export const PERIOD_TABLE_FROM = 560;

export type PeriodGridLayout = 'table' | 'stacked';

/** `table` on wide cards, otherwise each period's name sits above its own row of days. */
export function periodGridLayout(effectiveWidth: number): PeriodGridLayout {
  return effectiveWidth >= PERIOD_TABLE_FROM ? 'table' : 'stacked';
}

/**
 * How many day cells go on one line: all of them when they fit at `minCell` wide, otherwise an
 * even split over the fewest lines (4 + 3, not 6 + 1). Always at least 1.
 */
export function cellsPerRow(width: number, minCell: number, gap: number, count: number): number {
  const fit = Math.max(1, Math.floor((width + gap) / (minCell + gap)));
  if (fit >= count) return count;
  const lines = Math.ceil(count / fit);
  return Math.ceil(count / lines);
}
