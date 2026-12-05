// How Compare fits its card (it-19 D10, F8). Pure.

import { rangeLabel, shortMonthLabel, shortRangeLabel, type DayRange } from '@/domain/record-range';

/** From this effective card width: name, both periods and the change, side by side. */
export const COMPARE_WIDE_FROM = 560;
/** From this effective card width: name and both periods (mockup 180); the change goes below. */
export const COMPARE_PHONE_FROM = 340;

export type CompareLayout = 'wide' | 'phone' | 'stacked';
export type CompareMode = 'weeks' | 'months';

export function compareLayout(effectiveWidth: number): CompareLayout {
  if (effectiveWidth >= COMPARE_WIDE_FROM) return 'wide';
  if (effectiveWidth >= COMPARE_PHONE_FROM) return 'phone';
  return 'stacked';
}

/** A period's heading: "14 – 20 Sep" on phones, "14 – 20 Sep 2026" when wide; months as "Aug 2026". */
export function periodLabel(mode: CompareMode, range: DayRange, layout: CompareLayout): string {
  if (mode === 'months') return shortMonthLabel(range);
  return layout === 'wide' ? shortRangeLabel(range, true) : shortRangeLabel(range);
}

/** The spoken name of a period, always in full ("August 2026", "14 – 20 September 2026"). */
export function periodSpoken(range: DayRange): string {
  return rangeLabel(range);
}
