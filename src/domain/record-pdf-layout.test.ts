import { A4, MARGIN, type Measure, type PdfOp, type PdfPage } from './pdf-layout';
import { layoutRecordPdf, pdfMetadata, pdfSafeModel } from './record-pdf-layout';
import { barSegments } from './record-pdf-sections';
import { buildReportModel, type ReportInput, type ReportModel } from './record-report';
import { CONTEXT, historyRow, summary157 } from './test-helpers';

const measure: Measure = (t, size) => t.length * size * 0.5;
const texts = (page: PdfPage) => page.ops.flatMap((op) => (op.kind === 'text' ? [op.text] : []));

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  context: { ...CONTEXT, displayName: 'Rosa Dela Cruz' },
  summary: summary157(),
  notConfirmed: [
    historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed' }),
    historyRow({ day: '2026-09-19', localTime: '09:00', outcome: 'notConfirmed', medicationName: 'Amlodipine' }),
  ],
  notConfirmedTotal: 2,
  options: { includeNotConfirmed: true, includePeriods: true },
  fileName: 'Medify-record-Rosa-Dela-Cruz-14-20-Sep-2026-20260921-081512.pdf',
  ...over,
});

const model = (over: Partial<ReportInput> = {}): ReportModel => buildReportModel(input(over));

function longModel(): ReportModel {
  const rows = Array.from({ length: 200 }, (_, i) =>
    historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed', medicationName: `Medicine ${i}` }),
  );
  return model({ notConfirmed: rows, notConfirmedTotal: 230 });
}

function textWidth(op: PdfOp): number {
  return op.kind === 'text' ? measure(op.text, op.size, op.bold) : 0;
}

describe('layoutRecordPdf (161 / 162)', () => {
  it('a short report is one page with every section, numbered "Page 1 of 1"', () => {
    const pages = layoutRecordPdf(model(), measure);
    expect(pages).toHaveLength(1);
    const t = texts(pages[0]);
    ['Medify', 'Adherence summary', 'Generated 21 Sep 2026, 8:15 am', 'Name', 'Rosa Dela Cruz', 'Period', 'By medicine', 'Total',
      'Doses not confirmed', 'How to read this summary', 'Page 1 of 1'].forEach((s) => expect(t).toContain(s));
    expect(t.join(' ')).toContain('14 – 20 September 2026');
    expect(t.join(' ')).toContain('Most unconfirmed doses');
    expect(t[t.length - 1]).toBe('Page 1 of 1');
    expect(pages[0].ops.some((op) => op.kind === 'logo')).toBe(true);
    expect(pages[0].ops.filter((op) => op.kind === 'circle')).toHaveLength(4);
  });

  it('no Name fact without a display name; options off remove their sections', () => {
    const t = texts(layoutRecordPdf(model({ context: { ...CONTEXT, displayName: ' ' } }), measure)[0]);
    expect(t).not.toContain('Name');
    const plain = texts(layoutRecordPdf(model({ options: { includeNotConfirmed: false, includePeriods: false } }), measure)[0]);
    expect(plain.join(' ')).not.toContain('Doses not confirmed');
    expect(plain.join(' ')).not.toContain('Most unconfirmed doses');
    const none = texts(layoutRecordPdf(model({ notConfirmed: [], notConfirmedTotal: 0 }), measure)[0]);
    expect(none).toContain('No doses were left unconfirmed in this period.');
  });

  it('200 not-confirmed rows run over pages with "(continued)", a repeated header and page numbers', () => {
    const pages = layoutRecordPdf(longModel(), measure);
    expect(pages.length).toBeGreaterThan(1);
    const second = texts(pages[1]);
    expect(second[0]).toBe('Medify · Adherence summary · Rosa Dela Cruz · 14 – 20 September 2026');
    expect(second.slice(1, 5)).toEqual(['Doses not confirmed (continued)', 'Medicine', 'Day', 'Scheduled time']);
    pages.forEach((p, i) => expect(texts(p)[texts(p).length - 1]).toBe(`Page ${i + 1} of ${pages.length}`));
    const all = pages.flatMap(texts);
    expect(all.filter((s) => /^Medicine \d+$/.test(s))).toHaveLength(200);
    expect(all).toContain('and 30 more not shown');
  });

  it('every op stays inside the margins', () => {
    [model(), longModel()].forEach((m) =>
      layoutRecordPdf(m, measure).forEach((page) =>
        page.ops.forEach((op) => {
          const box =
            op.kind === 'line'
              ? { x1: op.x1, y1: op.y1, x2: op.x2, y2: op.y2 }
              : op.kind === 'rect'
                ? { x1: op.x, y1: op.y, x2: op.x + op.w, y2: op.y + op.h }
                : op.kind === 'circle'
                  ? { x1: op.x - op.r, y1: op.y - op.r, x2: op.x + op.r, y2: op.y + op.r }
                  : op.kind === 'logo'
                    ? { x1: op.x, y1: op.y, x2: op.x + op.size, y2: op.y + op.size }
                    : { x1: op.x, y1: op.y, x2: op.x + textWidth(op), y2: op.y };
          expect(box.x1).toBeGreaterThanOrEqual(MARGIN - 0.01);
          expect(box.y1).toBeGreaterThanOrEqual(MARGIN - 0.01);
          expect(box.x2).toBeLessThanOrEqual(A4.width - MARGIN + 0.01);
          expect(box.y2).toBeLessThanOrEqual(A4.height - MARGIN + 0.01);
        }),
      ),
    );
  });

  it('bar segments fill the bar exactly, in outcome order', () => {
    const segments = barSegments({ onTime: 13, late: 1, skipped: 0, notConfirmed: 1 }, 100, 250);
    expect(segments).toHaveLength(3);
    const used = segments.reduce((sum, s) => sum + s.w, 0) + 2 * (segments.length - 1);
    expect(used).toBeCloseTo(250);
    expect(segments[0].x).toBe(100);
    const last = segments[segments.length - 1];
    expect(last.x + last.w).toBeCloseTo(350);
    expect(barSegments({ onTime: 0, late: 0, skipped: 0, notConfirmed: 0 }, 0, 100)).toEqual([]);
  });

  it('strings the fonts cannot draw are mapped before layout', () => {
    const s = summary157();
    const m = model({
      context: { ...CONTEXT, displayName: 'José 💊 王' },
      summary: { ...s, byMedicine: [{ ...s.byMedicine[0], name: 'Peña –‑x' }] },
    });
    const safe = pdfSafeModel(m);
    expect(safe.name).toBe('José ?');
    expect(safe.table[0].name).toBe('Peña –-x');
    expect(m.name).toBe('José 💊 王');
    expect(texts(layoutRecordPdf(m, measure)[0])).toContain('José ?');
  });
});

describe('pdfMetadata', () => {
  it('names the person and period, and nothing else about them', () => {
    const meta = pdfMetadata(model());
    expect(meta).toEqual({
      title: 'Adherence summary – Rosa Dela Cruz – 14 – 20 September 2026',
      subject: 'Medicine adherence summary for 14 – 20 September 2026',
      author: 'Medify',
      creator: 'Medify',
      producer: 'Medify',
      language: 'en',
    });
    expect(JSON.stringify(meta)).not.toMatch(/\d{7,}/);
    expect(pdfMetadata(model({ context: { ...CONTEXT, displayName: '' } })).title).toBe('Adherence summary – 14 – 20 September 2026');
  });
});
