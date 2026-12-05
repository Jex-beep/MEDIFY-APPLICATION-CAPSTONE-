import type { DayKey } from '@/data/types';
import { boundsAround, type DayBounds } from '@/domain/date-range-input';
import { toDayKey } from '@/lib/dates';

/** Props shared by the native and web date fields (the old DateStepper's, plus `minValue`). */
export type DateFieldProps = {
  label: string;
  /** "yyyy-mm-dd" */
  value: string;
  onChange: (value: DayKey) => void;
  today: Date;
  error?: string | null;
  /** Earliest day, in days from `today` (default -90). */
  minDays?: number;
  /** Latest day, in days from `today` (default 365). */
  maxDays?: number;
  /** A later earliest day, e.g. "To" starts at "From" (it-19 D7). */
  minValue?: DayKey;
};

/** The days the field allows: around today, and not before `minValue`. */
export function dateFieldBounds(today: Date, minDays: number, maxDays: number, minValue?: DayKey): DayBounds {
  const around = boundsAround(toDayKey(today), { minDays, maxDays });
  const min = minValue && minValue > around.min && minValue <= around.max ? minValue : around.min;
  return { min, max: around.max };
}
