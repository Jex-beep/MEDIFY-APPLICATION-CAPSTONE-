import type { HistoryRow, OutcomeCounts, RecordContext, RecordSummary } from '@/data/record-types';
import { fromDayKey, isValidDayKey } from '@/lib/dates';

import { clockText, percentText, weekdayDayMonth } from './record-copy';
import { dueCount, onTimePercent } from './record-outcome';
import { mostUnconfirmedText } from './record-patterns';
import { rangeLabel, type DayRange } from './record-range';

/** At most this many not-confirmed doses are listed in the PDF. */
export const REPORT_ROW_CAP = 200;

export const HOW_TO_READ =
  'On time counts doses confirmed within their grace period. Late means the dose was confirmed after its time had passed. It is shown on its own, so it counts neither as on time nor as missed. Doses skipped on purpose are left out of the total.';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export interface ReportOptions {
  includeNotConfirmed: boolean;
  includePeriods: boolean;
}

export interface ReportInput {
  context: RecordContext;
  summary: RecordSummary;
  /** Not-confirmed doses in the range, oldest first (up to REPORT_ROW_CAP are shown). */
  notConfirmed: readonly HistoryRow[];
  notConfirmedTotal: number;
  options: ReportOptions;
  /** The unique PDF file name (record-file-name.ts); its stem titles the document. */
  fileName: string;
}

export interface ReportTableRow extends OutcomeCounts {
  name: string;
  percent: string;
}

export interface ReportBar {
  name: string;
  counts: OutcomeCounts;
  percent: string;
}

/** Plain strings and numbers; the HTML renderer escapes every one of them. */
export interface ReportModel {
  documentTitle: string;
  title: string;
  generated: string;
  /** Null when the account has no display name: the Name fact is left out. */
  name: string | null;
  periodLabel: string;
  medicinesLabel: string;
  percent: string;
  headline: string;
  percentLine: string;
  table: ReportTableRow[];
  total: ReportTableRow;
  bars: ReportBar[];
  notConfirmed: { rows: { medicine: string; day: string; time: string }[]; moreText: string | null } | null;
  pattern: string | null;
  howToRead: string;
  footer: string;
}

/** "2026-09-21T08:15" to "Generated 21 Sep 2026, 8:15 am". */
export function generatedText(local: string): string {
  const [day, time] = local.split('T');
  if (!isValidDayKey(day) || !/^\d{2}:\d{2}$/.test(time ?? '')) return 'Generated just now';
  const d = fromDayKey(day);
  return `Generated ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}, ${clockText(time)}`;
}

function tableRow(name: string, c: OutcomeCounts): ReportTableRow {
  return { name, ...pick(c), percent: percentText(onTimePercent(c)) };
}

function pick(c: OutcomeCounts): OutcomeCounts {
  return { onTime: c.onTime, late: c.late, skipped: c.skipped, notConfirmed: c.notConfirmed };
}

export function buildReportModel(input: ReportInput): ReportModel {
  const { context, summary, options } = input;
  const range: DayRange = { from: summary.from, to: summary.to };
  const due = dueCount(summary.totals);
  const shown = input.notConfirmed.slice(0, REPORT_ROW_CAP);
  const more = Math.max(0, input.notConfirmedTotal - shown.length);
  const names = summary.byMedicine.map((m) => m.name);
  return {
    documentTitle: input.fileName.replace(/\.pdf$/, ''),
    title: 'Adherence summary',
    generated: generatedText(summary.generatedLocal),
    name: context.displayName.trim() === '' ? null : context.displayName.trim(),
    periodLabel: rangeLabel(range),
    medicinesLabel: names.length > 0 ? names.join(', ') : 'None',
    percent: percentText(onTimePercent(summary.totals)),
    headline: 'Taken on time',
    percentLine:
      due === 0
        ? 'No doses were due in this period.'
        : `Took ${summary.totals.onTime} of ${due} doses that were due on time`,
    table: summary.byMedicine.map((m) => tableRow(m.name, m)),
    total: tableRow('Total', summary.totals),
    bars: summary.byMedicine.map((m) => ({ name: m.name, counts: pick(m), percent: percentText(onTimePercent(m)) })),
    notConfirmed: options.includeNotConfirmed
      ? {
          rows: shown.map((r) => ({
            medicine: r.medicationName,
            day: weekdayDayMonth(r.day),
            time: r.window ? `In the ${r.window}` : clockText(r.localTime),
          })),
          moreText: more > 0 ? `and ${more} more not shown` : null,
        }
      : null,
    pattern: options.includePeriods ? mostUnconfirmedText(summary.cells) : null,
    howToRead: HOW_TO_READ,
    footer: `${context.displayName.trim() === '' ? 'Prepared' : `Prepared by ${context.displayName.trim()}`} with Medify for a consultation. This is not a medical record and was not reviewed by a clinician.`,
  };
}
