/**
 * A small page-layout engine for the downloaded PDF. It knows nothing about PDFs: it turns
 * text, boxes and tables into positioned drawing operations on A4 pages, given a function
 * that measures text. Coordinates are in points from the TOP-left corner of the page; the
 * renderer flips them. Colours are "#rrggbb".
 */

export const A4 = { width: 595.28, height: 841.89 } as const;
/** 16 mm, as in the printed report. */
export const MARGIN = 45.35;
/** Kept free at the bottom of every page for the page number. */
export const FOOTER_SPACE = 24;
export const CONTENT_WIDTH = A4.width - 2 * MARGIN;
export const CONTENT_BOTTOM = A4.height - MARGIN - FOOTER_SPACE;
export const LINE_HEIGHT = 1.35;
/** Where the baseline sits in a line box, as a share of the font size. */
const BASELINE = 1.03;

export type PdfOp =
  | { kind: 'text'; x: number; y: number; size: number; bold: boolean; color: string; text: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { kind: 'circle'; x: number; y: number; r: number; color: string }
  | { kind: 'logo'; x: number; y: number; size: number };

export interface PdfPage {
  ops: readonly PdfOp[];
}

export type Measure = (text: string, size: number, bold: boolean) => number;

export interface TextStyle {
  size: number;
  bold?: boolean;
  color: string;
}

export function lineHeight(size: number): number {
  return size * LINE_HEIGHT;
}

/** A text op whose line box starts at `top`. */
export function textOp(text: string, x: number, top: number, style: TextStyle): PdfOp {
  return { kind: 'text', x, y: top + style.size * BASELINE, size: style.size, bold: style.bold ?? false, color: style.color, text };
}

function hardBreak(word: string, width: number, size: number, bold: boolean, measure: Measure): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const ch of word) {
    if (piece !== '' && measure(piece + ch, size, bold) > width) {
      pieces.push(piece);
      piece = ch;
    } else {
      piece += ch;
    }
  }
  return [...pieces, piece];
}

/** Word wrap to `width`; a word wider than a line is broken by characters. Never empty. */
export function wrapText(text: string, width: number, size: number, bold: boolean, measure: Measure): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ').filter((w) => w !== '')) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (measure(candidate, size, bold) <= width) {
      current = candidate;
      continue;
    }
    if (current !== '') lines.push(current);
    const pieces = measure(word, size, bold) > width ? hardBreak(word, width, size, bold, measure) : [word];
    lines.push(...pieces.slice(0, -1));
    current = pieces[pieces.length - 1];
  }
  return current === '' && lines.length > 0 ? lines : [...lines, current];
}

export interface TableColumn {
  width: number;
  align?: 'left' | 'right';
}

export interface TableCell {
  text: string;
  bold?: boolean;
  color?: string;
}

export interface TableStyle {
  size: number;
  headerSize: number;
  text: string;
  headerText: string;
  headerFill: string;
  border: string;
  padX: number;
  padY: number;
}

export interface TableSpec {
  columns: readonly TableColumn[];
  header: readonly string[];
  rows: readonly (readonly TableCell[])[];
  style: TableStyle;
  /** Drawn above the repeated header when the table runs onto a new page. */
  continuedTitle?: { text: string; style: TextStyle; gapAfter: number };
}

/** The height of one table row, given its cells. */
export function rowHeight(spec: TableSpec, cells: readonly TableCell[], size: number, measure: Measure): number {
  const lines = cells.map((c, i) =>
    wrapText(c.text, spec.columns[i].width - 2 * spec.style.padX, size, c.bold ?? false, measure).length,
  );
  return Math.max(1, ...lines) * lineHeight(size) + 2 * spec.style.padY;
}

const headerCells = (spec: TableSpec): TableCell[] => spec.header.map((text) => ({ text, bold: true }));

/** Room a table needs for its header and first row, so a heading is never left alone. */
export function tableStartHeight(spec: TableSpec, measure: Measure): number {
  const header = rowHeight(spec, headerCells(spec), spec.style.headerSize, measure);
  return header + (spec.rows.length > 0 ? rowHeight(spec, spec.rows[0], spec.style.size, measure) : 0);
}

export interface Layout {
  readonly y: number;
  /** True when it opened a new page because `height` did not fit. */
  ensureSpace(height: number, onNewPage?: () => void): boolean;
  advance(dy: number): void;
  add(op: PdfOp): void;
  /** Wrapped text at the cursor; may continue on the next page line by line. */
  addText(text: string, style: TextStyle, options?: { x?: number; width?: number; align?: 'left' | 'right' }): void;
  table(spec: TableSpec): void;
  pages(): PdfPage[];
}

export function createLayout(measure: Measure, onPageStart?: (layout: Layout) => void): Layout {
  const pages: PdfOp[][] = [[]];
  let y = MARGIN;
  let pageTop = MARGIN;

  const layout: Layout = {
    get y() {
      return y;
    },
    ensureSpace(height, onNewPage) {
      if (y + height <= CONTENT_BOTTOM || y <= pageTop) return false;
      pages.push([]);
      y = MARGIN;
      onPageStart?.(layout);
      pageTop = y;
      onNewPage?.();
      return true;
    },
    advance(dy) {
      y += dy;
    },
    add(op) {
      pages[pages.length - 1].push(op);
    },
    addText(text, style, options = {}) {
      const x = options.x ?? MARGIN;
      const width = options.width ?? CONTENT_WIDTH;
      const lh = lineHeight(style.size);
      for (const line of wrapText(text, width, style.size, style.bold ?? false, measure)) {
        layout.ensureSpace(lh);
        const lineX = options.align === 'right' ? x + width - measure(line, style.size, style.bold ?? false) : x;
        layout.add(textOp(line, lineX, y, style));
        y += lh;
      }
    },
    table(spec) {
      drawTable(layout, spec, measure);
    },
    pages() {
      return pages.map((ops) => ({ ops: [...ops] }));
    },
  };
  return layout;
}

function drawRow(layout: Layout, spec: TableSpec, cells: readonly TableCell[], size: number, measure: Measure): void {
  const { padX, padY } = spec.style;
  const top = layout.y;
  let x = MARGIN;
  cells.forEach((cell, i) => {
    const col = spec.columns[i];
    const style = { size, bold: cell.bold ?? false, color: cell.color ?? spec.style.text };
    const inner = col.width - 2 * padX;
    wrapText(cell.text, inner, size, style.bold, measure).forEach((line, n) => {
      const lineX = col.align === 'right' ? x + col.width - padX - measure(line, size, style.bold) : x + padX;
      layout.add(textOp(line, lineX, top + padY + n * lineHeight(size), style));
    });
    x += col.width;
  });
  layout.advance(rowHeight(spec, cells, size, measure));
}

function drawHeader(layout: Layout, spec: TableSpec, measure: Measure): void {
  const cells = headerCells(spec).map((c) => ({ ...c, color: spec.style.headerText }));
  const width = spec.columns.reduce((sum, c) => sum + c.width, 0);
  const h = rowHeight(spec, cells, spec.style.headerSize, measure);
  layout.add({ kind: 'rect', x: MARGIN, y: layout.y, w: width, h, color: spec.style.headerFill });
  drawRow(layout, spec, cells, spec.style.headerSize, measure);
}

/** A header row, then rows that never split; the header (and title) repeat on a new page. */
function drawTable(layout: Layout, spec: TableSpec, measure: Measure): void {
  const width = spec.columns.reduce((sum, c) => sum + c.width, 0);
  layout.ensureSpace(tableStartHeight(spec, measure));
  drawHeader(layout, spec, measure);
  const continued = () => {
    if (spec.continuedTitle) {
      layout.addText(spec.continuedTitle.text, spec.continuedTitle.style);
      layout.advance(spec.continuedTitle.gapAfter);
    }
    drawHeader(layout, spec, measure);
  };
  for (const row of spec.rows) {
    layout.ensureSpace(rowHeight(spec, row, spec.style.size, measure), continued);
    drawRow(layout, spec, row, spec.style.size, measure);
    const y = layout.y;
    layout.add({ kind: 'line', x1: MARGIN, y1: y, x2: MARGIN + width, y2: y, color: spec.style.border, width: 0.5 });
  }
}

/** "Page n of m" at the bottom right of every page, once the page count is known. */
export function withPageNumbers(pages: readonly PdfPage[], measure: Measure, style: TextStyle): PdfPage[] {
  const total = pages.length;
  return pages.map((page, i) => {
    const text = `Page ${i + 1} of ${total}`;
    const x = A4.width - MARGIN - measure(text, style.size, style.bold ?? false);
    const top = A4.height - MARGIN - lineHeight(style.size);
    return { ops: [...page.ops, textOp(text, x, top, style)] };
  });
}
