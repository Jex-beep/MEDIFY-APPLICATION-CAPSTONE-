import {
  CONTENT_WIDTH,
  createLayout,
  lineHeight,
  MARGIN,
  tableStartHeight,
  textOp,
  withPageNumbers,
  type Layout,
  type Measure,
  type PdfPage,
  type TextStyle,
} from './pdf-layout';
import { toPdfText } from './pdf-text';
import {
  bars,
  byMedicineTable,
  facts,
  footer,
  heading,
  hero,
  howToRead,
  legend,
  notConfirmed,
  pattern,
} from './record-pdf-sections';
import type { ReportModel, ReportTableRow } from './record-report';
import { REPORT_COLOURS as C } from './record-report-style';

/** The downloaded PDF (extra D-D): the same ReportModel as the HTML, laid out on A4. */

const LOGO_SIZE = 40;
const RIGHT = MARGIN + CONTENT_WIDTH;
const MUTED_SMALL: TextStyle = { size: 8.5, color: C.muted };

const row = (r: ReportTableRow): ReportTableRow => ({ ...r, name: toPdfText(r.name), percent: toPdfText(r.percent) });

/** Every string mapped onto what the PDF fonts can draw. Returns a new model. */
export function pdfSafeModel(m: ReportModel): ReportModel {
  const t = toPdfText;
  return {
    ...m,
    documentTitle: t(m.documentTitle),
    title: t(m.title),
    generated: t(m.generated),
    name: m.name === null ? null : t(m.name),
    periodLabel: t(m.periodLabel),
    medicinesLabel: t(m.medicinesLabel),
    percent: t(m.percent),
    headline: t(m.headline),
    percentLine: t(m.percentLine),
    table: m.table.map(row),
    total: row(m.total),
    bars: m.bars.map((b) => ({ ...b, name: t(b.name), percent: t(b.percent) })),
    notConfirmed: m.notConfirmed && {
      rows: m.notConfirmed.rows.map((r) => ({ medicine: t(r.medicine), day: t(r.day), time: t(r.time) })),
      moreText: m.notConfirmed.moreText === null ? null : t(m.notConfirmed.moreText),
    },
    pattern: m.pattern === null ? null : t(m.pattern),
    howToRead: t(m.howToRead),
    footer: t(m.footer),
  };
}

/** Logo, "Medify", and the title with the generated time on the right, over a rule. */
function pageOneHeader(l: Layout, m: ReportModel, measure: Measure): void {
  const top = l.y;
  const brand: TextStyle = { size: 18, bold: true, color: C.brand };
  const title: TextStyle = { size: 14, bold: true, color: C.text };
  const generated: TextStyle = { size: 9, color: C.muted };
  l.add({ kind: 'logo', x: MARGIN, y: top, size: LOGO_SIZE });
  l.add(textOp('Medify', MARGIN + LOGO_SIZE + 8, top + (LOGO_SIZE - lineHeight(brand.size)) / 2, brand));
  const titleTop = top + LOGO_SIZE - lineHeight(title.size) - lineHeight(generated.size);
  l.add(textOp(m.title, RIGHT - measure(m.title, title.size, true), titleTop, title));
  const genTop = titleTop + lineHeight(title.size);
  l.add(textOp(m.generated, RIGHT - measure(m.generated, generated.size, false), genTop, generated));
  const ruleY = top + LOGO_SIZE + 10;
  l.add({ kind: 'line', x1: MARGIN, y1: ruleY, x2: RIGHT, y2: ruleY, color: C.border, width: 1 });
  l.advance(LOGO_SIZE + 10 + 14);
}

/** Pages 2 onwards: "Medify · Adherence summary · {name} · {period}" over a rule. */
function runningHeader(l: Layout, m: ReportModel): void {
  const text = ['Medify', m.title, m.name, m.periodLabel].filter((s): s is string => s !== null).join(' · ');
  l.addText(text, MUTED_SMALL);
  l.add({ kind: 'line', x1: MARGIN, y1: l.y + 4, x2: RIGHT, y2: l.y + 4, color: C.border, width: 0.5 });
  l.advance(14);
}

export function layoutRecordPdf(model: ReportModel, measure: Measure): PdfPage[] {
  const m = pdfSafeModel(model);
  const l = createLayout(measure, (next) => runningHeader(next, m));
  pageOneHeader(l, m, measure);
  facts(l, m, measure);
  hero(l, m, measure);
  const table = byMedicineTable(m);
  heading(l, 'By medicine', tableStartHeight(table, measure));
  l.table(table);
  bars(l, m, measure);
  legend(l, measure);
  notConfirmed(l, m, measure);
  pattern(l, m, measure);
  howToRead(l, m);
  footer(l, m, measure);
  return withPageNumbers(l.pages(), measure, MUTED_SMALL);
}

export interface PdfMetadata {
  title: string;
  subject: string;
  author: string;
  creator: string;
  producer: string;
  language: string;
}

/** Document properties. Never the phone number or an id; the producer hides the library. */
export function pdfMetadata(model: ReportModel): PdfMetadata {
  const m = pdfSafeModel(model);
  return {
    title: [m.title, m.name, m.periodLabel].filter((s): s is string => s !== null).join(' – '),
    subject: `Medicine adherence summary for ${m.periodLabel}`,
    author: 'Medify',
    creator: 'Medify',
    producer: 'Medify',
    language: 'en',
  };
}
