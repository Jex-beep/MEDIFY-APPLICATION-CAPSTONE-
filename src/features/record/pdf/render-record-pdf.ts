import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';

import { A4, type Measure, type PdfOp } from '@/domain/pdf-layout';
import { layoutRecordPdf, pdfMetadata } from '@/domain/record-pdf-layout';
import type { ReportModel } from '@/domain/record-report';
import { hexToRgb01, LOGO, REPORT_COLOURS } from '@/domain/record-report-style';

/**
 * The only place pdf-lib is used (extra D-A). Loaded on demand on the web, so it is never in
 * the main bundle. It draws the laid-out pages with the built-in Helvetica fonts: nothing is
 * fetched or embedded.
 */

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

function colour(hex: string) {
  const c = hexToRgb01(hex);
  return rgb(c.r, c.g, c.b);
}

function drawLogo(page: PDFPage, x: number, top: number, size: number): void {
  const scale = size / LOGO.viewBox;
  const y = A4.height - top;
  page.drawSvgPath(LOGO.frame, { x, y, scale, color: colour(REPORT_COLOURS.brand) });
  page.drawSvgPath(LOGO.capsuleTop, { x, y, scale, color: colour(REPORT_COLOURS.accent) });
  page.drawSvgPath(LOGO.capsuleBottom, { x, y, scale, color: colour(REPORT_COLOURS.white) });
  page.drawCircle({
    x: x + LOGO.dot.cx * scale,
    y: y - LOGO.dot.cy * scale,
    size: LOGO.dot.r * scale,
    color: colour(REPORT_COLOURS.white),
  });
}

/** Layout coordinates run down from the top; PDF ones run up from the bottom. */
function drawOp(page: PDFPage, op: PdfOp, fonts: Fonts): void {
  const flip = (y: number) => A4.height - y;
  switch (op.kind) {
    case 'text':
      page.drawText(op.text, { x: op.x, y: flip(op.y), size: op.size, font: op.bold ? fonts.bold : fonts.regular, color: colour(op.color) });
      return;
    case 'rect':
      page.drawRectangle({ x: op.x, y: flip(op.y + op.h), width: op.w, height: op.h, color: colour(op.color) });
      return;
    case 'line':
      page.drawLine({
        start: { x: op.x1, y: flip(op.y1) },
        end: { x: op.x2, y: flip(op.y2) },
        thickness: op.width,
        color: colour(op.color),
      });
      return;
    case 'circle':
      page.drawCircle({ x: op.x, y: flip(op.y), size: op.r, color: colour(op.color) });
      return;
    case 'logo':
      drawLogo(page, op.x, op.y, op.size);
  }
}

/** The report as PDF bytes, A4, with selectable text and document properties set. */
export async function renderRecordPdf(model: ReportModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const meta = pdfMetadata(model);
  doc.setTitle(meta.title, { showInWindowTitleBar: true });
  doc.setSubject(meta.subject);
  doc.setAuthor(meta.author);
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  doc.setLanguage(meta.language);

  const measure: Measure = (text, size, bold) => (bold ? fonts.bold : fonts.regular).widthOfTextAtSize(text, size);
  layoutRecordPdf(model, measure).forEach((laidOut) => {
    const page = doc.addPage([A4.width, A4.height]);
    laidOut.ops.forEach((op) => drawOp(page, op, fonts));
  });
  return doc.save();
}
