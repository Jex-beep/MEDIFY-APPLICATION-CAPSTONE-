import { decodePDFRawStream, PDFDocument, PDFRawStream, StandardFonts } from 'pdf-lib';

import type { Measure } from '@/domain/pdf-layout';
import { WINANSI } from '@/domain/pdf-text';
import { layoutRecordPdf } from '@/domain/record-pdf-layout';
import { buildReportModel, type ReportInput } from '@/domain/record-report';
import { CONTEXT, historyRow, summary157 } from '@/domain/test-helpers';

import { renderRecordPdf } from './render-record-pdf';

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  context: { ...CONTEXT, displayName: 'Rosa Dela Cruz' },
  summary: summary157(),
  notConfirmed: [historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed' })],
  notConfirmedTotal: 1,
  options: { includeNotConfirmed: true, includePeriods: true },
  fileName: 'Medify-record-Rosa-Dela-Cruz-14-20-Sep-2026-20260921-081512.pdf',
  ...over,
});

const PERIOD = '14 – 20 September 2026';

const latin1 = (bytes: Uint8Array): string => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

/** Test-only: every stream in the file, decoded (Flate), as one Latin-1 string. */
async function contentText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.context
    .enumerateIndirectObjects()
    .flatMap(([, obj]) => (obj instanceof PDFRawStream ? [latin1(decodePDFRawStream(obj).decode())] : []))
    .join('\n');
}

/** "<526F7361>": how pdf-lib writes WinAnsi text in a content stream (Latin-1 for these). */
function hexWinAnsi(s: string): string {
  return Array.from(s, (ch) => ch.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
}

describe('renderRecordPdf', () => {
  it('makes a one-page A4 PDF with the document properties set', async () => {
    const bytes = await renderRecordPdf(buildReportModel(input()));
    expect(latin1(bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(595.28, 1);
    expect(height).toBeCloseTo(841.89, 1);
    expect(doc.getTitle()).toContain('Rosa Dela Cruz');
    expect(doc.getTitle()).toContain(PERIOD);
    expect(doc.getAuthor()).toBe('Medify');
    expect(doc.getProducer()).toBe('Medify');
    expect(doc.getCreator()).toBe('Medify');
    expect(doc.getSubject()).toContain(PERIOD);
    const text = (await contentText(bytes)).toUpperCase();
    expect(text).toContain(hexWinAnsi('Rosa Dela Cruz'));
    expect(text).toContain(hexWinAnsi(PERIOD.replace('–', '\u0096')));
    expect(text).toContain(hexWinAnsi('Page 1 of 1'));
  });

  it('a long list has as many pages as the layout', async () => {
    const rows = Array.from({ length: 200 }, () => historyRow({ day: '2026-09-17', outcome: 'notConfirmed' }));
    const model = buildReportModel(input({ notConfirmed: rows, notConfirmedTotal: 200 }));
    const doc = await PDFDocument.load(await renderRecordPdf(model));
    const reference = await PDFDocument.create();
    const regular = await reference.embedFont(StandardFonts.Helvetica);
    const bold = await reference.embedFont(StandardFonts.HelveticaBold);
    const measure: Measure = (t, size, isBold) => (isBold ? bold : regular).widthOfTextAtSize(t, size);
    expect(doc.getPageCount()).toBe(layoutRecordPdf(model, measure).length);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it('names with accents, emoji, dashes and odd spaces render without throwing', async () => {
    const s = summary157();
    const model = buildReportModel(
      input({
        context: { ...CONTEXT, displayName: 'José Peña 💊 王' },
        summary: { ...s, byMedicine: [{ ...s.byMedicine[0], name: 'Peña 💊 – “Test” Ibáñez' }] },
        notConfirmed: [historyRow({ day: '2026-09-17', outcome: 'notConfirmed', medicationName: 'Ibáñez –−x' })],
      }),
    );
    const bytes = await renderRecordPdf(model);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it('every character the text mapper keeps is in Helvetica', async () => {
    const doc = await PDFDocument.create();
    for (const name of [StandardFonts.Helvetica, StandardFonts.HelveticaBold]) {
      const charset = new Set((await doc.embedFont(name)).getCharacterSet());
      expect([...WINANSI].filter((cp) => !charset.has(cp))).toEqual([]);
    }
  });
});
