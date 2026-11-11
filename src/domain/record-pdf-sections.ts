import type { OutcomeCounts } from '@/data/record-types';

import {
  CONTENT_WIDTH,
  lineHeight,
  MARGIN,
  tableStartHeight,
  textOp,
  wrapText,
  type Layout,
  type Measure,
  type TableCell,
  type TableSpec,
  type TextStyle,
} from './pdf-layout';
import { OUTCOME_LABELS, OUTCOME_ORDER } from './record-copy';
import type { ReportModel, ReportTableRow } from './record-report';
import { REPORT_COLOURS as C, SEGMENT_COLOURS } from './record-report-style';

/** The body of the downloaded PDF, section by section, mirroring the printable HTML (161 / 162). */

const RIGHT = MARGIN + CONTENT_WIDTH;
export const H2: TextStyle = { size: 12, bold: true, color: C.text };
const MUTED_SMALL: TextStyle = { size: 8.5, color: C.muted };
const BAR_HEIGHT = 8;
const BAR_GAP = 2;

const TABLE_STYLE = {
  size: 10,
  headerSize: 9,
  text: C.text,
  headerText: C.muted,
  headerFill: C.surfaceMuted,
  border: C.border,
  padX: 6,
  padY: 5,
} as const;

/** A heading, kept on the same page as `keepWith` points of what follows it. */
export function heading(l: Layout, text: string, keepWith: number): void {
  l.ensureSpace(18 + lineHeight(H2.size) + 6 + keepWith);
  l.advance(18);
  l.addText(text, H2);
  l.advance(6);
}

/** Name, Period and Medicines side by side. */
export function facts(l: Layout, m: ReportModel, measure: Measure): void {
  const cols = [
    ...(m.name === null ? [] : [['Name', m.name]]),
    ['Period', m.periodLabel],
    ['Medicines', m.medicinesLabel],
  ];
  const gap = 24;
  const width = (CONTENT_WIDTH - gap * (cols.length - 1)) / cols.length;
  const label: TextStyle = { size: 9, color: C.muted };
  const value: TextStyle = { size: 11, bold: true, color: C.text };
  const top = l.y;
  const heights = cols.map(([name, text], i) => {
    const x = MARGIN + i * (width + gap);
    l.add(textOp(name, x, top, label));
    const lines = wrapText(text, width, value.size, true, measure);
    lines.forEach((line, n) => l.add(textOp(line, x, top + lineHeight(label.size) + n * lineHeight(value.size), value)));
    return lineHeight(label.size) + lines.length * lineHeight(value.size);
  });
  l.advance(Math.max(...heights) + 14);
}

/** The big on-time number in a tinted box, kept on one page. */
export function hero(l: Layout, m: ReportModel, measure: Measure): void {
  const pad = { x: 20, y: 14 };
  const pct: TextStyle = { size: 28, bold: true, color: C.takenStrong };
  const pctWidth = measure(m.percent, pct.size, true);
  const textX = MARGIN + pad.x + pctWidth + 20;
  const textWidth = RIGHT - pad.x - textX;
  const headline = wrapText(m.headline, textWidth, 11, true, measure);
  const line = wrapText(m.percentLine, textWidth, 11, false, measure);
  const textHeight = (headline.length + line.length) * lineHeight(11);
  const inner = Math.max(lineHeight(pct.size), textHeight);
  l.ensureSpace(inner + 2 * pad.y);
  const top = l.y;
  l.add({ kind: 'rect', x: MARGIN, y: top, w: CONTENT_WIDTH, h: inner + 2 * pad.y, color: C.takenSoft });
  l.add(textOp(m.percent, MARGIN + pad.x, top + pad.y + (inner - lineHeight(pct.size)) / 2, pct));
  const textTop = top + pad.y + (inner - textHeight) / 2;
  [...headline.map((t) => ({ t, bold: true })), ...line.map((t) => ({ t, bold: false }))].forEach((row, n) =>
    l.add(textOp(row.t, textX, textTop + n * lineHeight(11), { size: 11, bold: row.bold, color: C.text })),
  );
  l.advance(inner + 2 * pad.y);
}

function countCells(r: ReportTableRow, bold: boolean): TableCell[] {
  return [
    { text: r.name, bold },
    { text: String(r.onTime), bold },
    { text: String(r.late), bold },
    { text: String(r.skipped), bold },
    { text: String(r.notConfirmed), bold, color: r.notConfirmed > 0 ? C.alertStrong : undefined },
    { text: r.percent, bold },
  ];
}

export function byMedicineTable(m: ReportModel): TableSpec {
  // "Not confirmed" (9 pt bold) needs ~61 pt, so it gets a wider column and never wraps.
  const right = { width: CONTENT_WIDTH * 0.115, align: 'right' as const };
  const notConfirmed = { width: CONTENT_WIDTH * 0.16, align: 'right' as const };
  return {
    columns: [{ width: CONTENT_WIDTH * 0.38 }, right, right, right, notConfirmed, right],
    header: ['Medicine', 'Taken', 'Late', 'Skipped', 'Not confirmed', 'On time'],
    rows: [...m.table.map((r) => countCells(r, false)), countCells(m.total, true)],
    style: TABLE_STYLE,
  };
}

export interface Segment {
  x: number;
  w: number;
  color: string;
}

/** Bar segments in outcome order, widths in proportion, 2 pt apart, filling `width` exactly. */
export function barSegments(counts: OutcomeCounts, x: number, width: number): Segment[] {
  const shown = OUTCOME_ORDER.filter((o) => counts[o] > 0);
  const total = shown.reduce((sum, o) => sum + counts[o], 0);
  if (total === 0) return [];
  const room = width - BAR_GAP * (shown.length - 1);
  let left = x;
  return shown.map((o) => {
    const segment = { x: left, w: (room * counts[o]) / total, color: SEGMENT_COLOURS[o] };
    left += segment.w + BAR_GAP;
    return segment;
  });
}

/** One bar per medicine: name, the outcome bar and the on-time percent. */
export function bars(l: Layout, m: ReportModel, measure: Measure): void {
  const nameWidth = CONTENT_WIDTH * 0.25;
  const pctWidth = CONTENT_WIDTH * 0.1;
  const barX = MARGIN + nameWidth + 8;
  const barWidth = CONTENT_WIDTH - nameWidth - pctWidth - 16;
  const name: TextStyle = { size: 9, color: C.text };
  const pct: TextStyle = { size: 9, bold: true, color: C.takenStrong };
  l.advance(10);
  m.bars.forEach((b) => {
    const lines = wrapText(b.name, nameWidth, name.size, false, measure);
    const h = Math.max(lines.length * lineHeight(name.size), BAR_HEIGHT);
    l.ensureSpace(h + 4);
    const top = l.y + 2;
    lines.forEach((line, n) => l.add(textOp(line, MARGIN, top + n * lineHeight(name.size), name)));
    barSegments(b.counts, barX, barWidth).forEach((s) =>
      l.add({ kind: 'rect', x: s.x, y: top + (h - BAR_HEIGHT) / 2, w: s.w, h: BAR_HEIGHT, color: s.color }),
    );
    const pctTop = top + (h - lineHeight(pct.size)) / 2;
    l.add(textOp(b.percent, RIGHT - measure(b.percent, pct.size, true), pctTop, pct));
    l.advance(h + 4);
  });
}

/** Coloured dots with the outcome names, wrapping onto more lines when needed. */
export function legend(l: Layout, measure: Measure): void {
  const lh = lineHeight(MUTED_SMALL.size);
  l.advance(4);
  l.ensureSpace(lh);
  let x = MARGIN;
  OUTCOME_ORDER.forEach((o) => {
    const label = OUTCOME_LABELS[o];
    const width = 12 + measure(label, MUTED_SMALL.size, false);
    if (x > MARGIN && x + width > RIGHT) {
      l.advance(lh);
      l.ensureSpace(lh);
      x = MARGIN;
    }
    l.add({ kind: 'circle', x: x + 4, y: l.y + lh / 2, r: 4, color: SEGMENT_COLOURS[o] });
    l.add(textOp(label, x + 12, l.y, MUTED_SMALL));
    x += width + 10;
  });
  l.advance(lh);
}

/** The not-confirmed list; when it runs over, the next page says "(continued)". */
export function notConfirmed(l: Layout, m: ReportModel, measure: Measure): void {
  if (!m.notConfirmed) return;
  const body: TextStyle = { size: 10, color: C.text };
  if (m.notConfirmed.rows.length === 0) {
    heading(l, 'Doses not confirmed', lineHeight(body.size));
    l.addText('No doses were left unconfirmed in this period.', body);
  } else {
    const spec: TableSpec = {
      columns: [{ width: CONTENT_WIDTH * 0.5 }, { width: CONTENT_WIDTH * 0.25 }, { width: CONTENT_WIDTH * 0.25 }],
      header: ['Medicine', 'Day', 'Scheduled time'],
      rows: m.notConfirmed.rows.map((r) => [{ text: r.medicine }, { text: r.day }, { text: r.time }]),
      style: TABLE_STYLE,
      continuedTitle: { text: 'Doses not confirmed (continued)', style: H2, gapAfter: 6 },
    };
    heading(l, 'Doses not confirmed', tableStartHeight(spec, measure));
    l.table(spec);
  }
  if (m.notConfirmed.moreText) {
    l.advance(4);
    l.addText(m.notConfirmed.moreText, { size: 9, color: C.muted });
  }
}

/** The "most unconfirmed" line in a tinted box. */
export function pattern(l: Layout, m: ReportModel, measure: Measure): void {
  if (m.pattern === null) return;
  const style: TextStyle = { size: 10, color: C.lateStrong };
  const lines = wrapText(m.pattern, CONTENT_WIDTH - 24, style.size, false, measure);
  const h = lines.length * lineHeight(style.size) + 16;
  l.advance(10);
  l.ensureSpace(h);
  const top = l.y;
  l.add({ kind: 'rect', x: MARGIN, y: top, w: CONTENT_WIDTH, h, color: C.lateSoft });
  lines.forEach((line, n) => l.add(textOp(line, MARGIN + 12, top + 8 + n * lineHeight(style.size), style)));
  l.advance(h);
}

export function howToRead(l: Layout, m: ReportModel): void {
  const style: TextStyle = { size: 9, color: C.muted };
  heading(l, 'How to read this summary', lineHeight(style.size));
  l.addText(m.howToRead, style);
}

/** The disclaimer under a rule, kept together. */
export function footer(l: Layout, m: ReportModel, measure: Measure): void {
  const lines = wrapText(m.footer, CONTENT_WIDTH, MUTED_SMALL.size, false, measure);
  l.ensureSpace(24 + 8 + lines.length * lineHeight(MUTED_SMALL.size));
  l.advance(24);
  l.add({ kind: 'line', x1: MARGIN, y1: l.y, x2: RIGHT, y2: l.y, color: C.border, width: 1 });
  l.advance(8);
  l.addText(m.footer, MUTED_SMALL);
}
