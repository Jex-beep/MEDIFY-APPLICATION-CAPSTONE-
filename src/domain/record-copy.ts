import type { ChipTone } from '@/components/ui/Chip';
import type { DoseOutcome, HistoryOutcome, HistoryRow, OutcomeCounts, TrendBucket, TrendPoint } from '@/data/record-types';
import type { DayKey, PeriodOfDay } from '@/data/types';
import { fromDayKey } from '@/lib/dates';
import { formatMinutes } from '@/lib/format';

import { dueCount, onTimePercent } from './record-outcome';
import { SHORT_WEEKDAYS, weekdayIndex } from './record-patterns';
import { shortRangeLabel, type DayRange } from './record-range';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MINUS = '−';
export const NO_VALUE = '–';

export const OUTCOME_ORDER: readonly DoseOutcome[] = ['onTime', 'late', 'skipped', 'notConfirmed'];

export const OUTCOME_LABELS: Readonly<Record<DoseOutcome, string>> = {
  onTime: 'Taken',
  late: 'Confirmed late',
  skipped: 'Skipped on purpose',
  notConfirmed: 'Not confirmed',
};

export const OUTCOME_TONES: Readonly<Record<DoseOutcome, ChipTone>> = {
  onTime: 'taken',
  late: 'late',
  skipped: 'neutral',
  notConfirmed: 'alert',
};

/** History also lists as-needed intakes (it-9 D6); counts and bars never do. */
export const HISTORY_OUTCOME_LABELS: Readonly<Record<HistoryOutcome, string>> = {
  ...OUTCOME_LABELS,
  asNeeded: 'As needed',
};

export const HISTORY_OUTCOME_TONES: Readonly<Record<HistoryOutcome, ChipTone>> = {
  ...OUTCOME_TONES,
  asNeeded: 'neutral',
};

export function doses(n: number): string {
  return `${n} ${n === 1 ? 'dose' : 'doses'}`;
}

/** "Taken: 13 doses" for each non-zero outcome, in the 157 order. */
export function outcomeLines(c: OutcomeCounts): { outcome: DoseOutcome; text: string }[] {
  return OUTCOME_ORDER.filter((o) => c[o] > 0).map((o) => ({ outcome: o, text: `${OUTCOME_LABELS[o]}: ${doses(c[o])}` }));
}

export function percentText(p: number | null): string {
  return p === null ? NO_VALUE : `${p}%`;
}

export const NOTHING_DUE = 'No doses were due in this period yet.';

/** "19 of 22 doses that were due were taken on time. 1 more was taken late." (D7) */
export function summarySentence(c: OutcomeCounts): string {
  const due = dueCount(c);
  if (due === 0) return NOTHING_DUE;
  const late = c.late === 0 ? '' : ` ${c.late} more ${c.late === 1 ? 'was' : 'were'} taken late.`;
  return `${c.onTime} of ${due} doses that were due were taken on time.${late}`;
}

const BAR_WORDS: Readonly<Record<DoseOutcome, string>> = {
  onTime: 'taken on time',
  late: 'confirmed late',
  skipped: 'skipped on purpose',
  notConfirmed: 'not confirmed',
};

/** "Metformin: 13 taken on time, 1 confirmed late, 1 not confirmed". */
export function outcomeBarLabel(name: string, c: OutcomeCounts): string {
  const parts = OUTCOME_ORDER.filter((o) => c[o] > 0).map((o) => `${c[o]} ${BAR_WORDS[o]}`);
  return `${name}: ${parts.length > 0 ? parts.join(', ') : 'no doses yet'}`;
}

/** "HH:mm" to "8:03 pm". */
export function clockText(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return formatMinutes(h * 60 + m);
}

/** "19 Sep". */
export function dayMonth(day: DayKey): string {
  const d = fromDayKey(day);
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

/** "Thu 18 Sep". */
export function weekdayDayMonth(day: DayKey): string {
  return `${SHORT_WEEKDAYS[weekdayIndex(day)]} ${dayMonth(day)}`;
}

const WINDOW_WORDS: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'in the morning',
  afternoon: 'in the afternoon',
  evening: 'in the evening',
};

/** "Due 8:00 pm, 19 Sep" or "Due in the evening, 19 Sep". */
export function dueText(row: HistoryRow): string {
  const when = row.window ? WINDOW_WORDS[row.window] : clockText(row.localTime);
  return `Due ${when}, ${dayMonth(row.day)}`;
}

/** "Due 8:00 pm, 19 Sep · Confirmed 8:03 pm" (late: "Confirmed late 4:20 pm"; skipped: "Skipped 9:02 pm"). */
export function historyLine(row: HistoryRow): string {
  const otherDay = row.confirmedDay && row.confirmedDay !== row.day ? `, ${dayMonth(row.confirmedDay)}` : '';
  switch (row.outcome) {
    case 'onTime':
      return row.confirmedTime ? `${dueText(row)} · Confirmed ${clockText(row.confirmedTime)}${otherDay}` : dueText(row);
    case 'late':
      return row.confirmedTime
        ? `${dueText(row)} · Confirmed late ${clockText(row.confirmedTime)}${otherDay}`
        : dueText(row);
    case 'skipped':
      return row.skippedTime ? `${dueText(row)} · Skipped ${clockText(row.skippedTime)}` : dueText(row);
    case 'notConfirmed':
      return dueText(row);
    case 'asNeeded':
      // No due time: an intake is only ever "taken at".
      return `Taken at ${clockText(row.localTime)}, ${dayMonth(row.day)}`;
  }
}

/** FR-21a: "Confirmation withdrawn at 8:05 pm", or null. */
export function withdrawnLine(row: HistoryRow): string | null {
  return row.withdrawnTime ? `Confirmation withdrawn at ${clockText(row.withdrawnTime)}` : null;
}

/** "Thu 18 Sep · scheduled 8:00 am" (missed-dose cards). */
export function missedLine(row: HistoryRow): string {
  const when = row.window ? `in the ${row.window}` : clockText(row.localTime);
  return `${weekdayDayMonth(row.day)} · scheduled ${when}`;
}

/** "Metformin 500 mg", or "Metformin 500 mg tablet" with the form. */
export function medicineTitle(row: Pick<HistoryRow, 'medicationName' | 'dosage' | 'form'>, withForm = false): string {
  const form = withForm && row.form ? ` ${row.form}` : '';
  return `${row.medicationName} ${row.dosage}${form}`;
}

/** "14 – 20 September 2026 · 3 doses not confirmed in time". */
export function missedHeader(label: string, n: number): string {
  return `${label} · ${doses(n)} not confirmed in time`;
}

/** The weekly missed-dose report card (it-14 D5): the push's words, without "Tap to see which ones." */
export const MISSED_REPORT_TITLE = 'Your weekly missed-dose report is ready';
export const MISSED_REPORT_ACTION = 'See which ones';

/** "3 doses weren't confirmed in time last week." / "1 dose wasn't confirmed in time last week." */
export function missedReportBody(n: number): string {
  const what = n === 1 ? "1 dose wasn't" : `${n} doses weren't`;
  return `${what} confirmed in time last week.`;
}

/** Compare: "+1", "−1", "0". */
export function countChange(a: number, b: number): string {
  const d = b - a;
  if (d === 0) return '0';
  return d > 0 ? `+${d}` : `${MINUS}${-d}`;
}

/** Compare: "+4 points", "−1 point", "0 points", or "–" when either side had nothing due. */
export function percentChange(a: number | null, b: number | null): string {
  if (a === null || b === null) return NO_VALUE;
  const d = b - a;
  const unit = Math.abs(d) === 1 ? 'point' : 'points';
  if (d === 0) return `0 ${unit}`;
  return d > 0 ? `+${d} ${unit}` : `${MINUS}${-d} ${unit}`;
}

/** "1 – 30 Sep 2026 · 2 medicines, 88 doses, 89% on time" (D7). */
export function previewLine(range: DayRange, medicineCount: number, totals: OutcomeCounts): string {
  const meds = `${medicineCount} ${medicineCount === 1 ? 'medicine' : 'medicines'}`;
  const p = onTimePercent(totals);
  const pct = p === null ? 'nothing due yet' : `${p}% on time`;
  return `${shortRangeLabel(range, true)} · ${meds}, ${doses(dueCount(totals))}, ${pct}`;
}

/** "Jul 78% · Aug – · Sep 87%" (weeks: "14 Sep 87%"). */
export function trendText(points: readonly TrendPoint[], bucket: TrendBucket): string {
  return points
    .map((p) => {
      const label = bucket === 'month' ? SHORT_MONTHS[fromDayKey(p.start).getMonth()] : dayMonth(p.start);
      return `${label} ${percentText(onTimePercent(p))}`;
    })
    .join(' · ');
}

export const DIRECTION_TEXT = {
  rising: 'Rising ↑',
  falling: 'Falling ↓',
  steady: 'Steady',
  notEnough: 'Not enough doses yet to show a trend',
} as const;
