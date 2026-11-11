import {
  A4,
  CONTENT_BOTTOM,
  createLayout,
  MARGIN,
  withPageNumbers,
  wrapText,
  type Measure,
  type PdfOp,
  type TableSpec,
} from './pdf-layout';

const measure: Measure = (t, size) => t.length * size * 0.5;
const texts = (ops: readonly PdfOp[]) => ops.flatMap((op) => (op.kind === 'text' ? [op.text] : []));
const STYLE = { size: 10, color: '#000000' };

function spec(rows: number, continued = true): TableSpec {
  return {
    columns: [{ width: 300 }, { width: 100, align: 'right' }],
    header: ['Medicine', 'Day'],
    rows: Array.from({ length: rows }, (_, i) => [{ text: `Row ${i}` }, { text: String(i) }]),
    style: { size: 10, headerSize: 9, text: '#000000', headerText: '#555555', headerFill: '#eeeeee', border: '#dddddd', padX: 6, padY: 5 },
    continuedTitle: continued ? { text: 'List (continued)', style: { size: 12, bold: true, color: '#000000' }, gapAfter: 6 } : undefined,
  };
}

describe('wrapText', () => {
  it('keeps a short line, wraps at words and breaks a long word', () => {
    expect(wrapText('one two', 100, 10, false, measure)).toEqual(['one two']);
    expect(wrapText('aaaa bbbb cccc', 40, 10, false, measure)).toEqual(['aaaa', 'bbbb', 'cccc']);
    expect(wrapText('abcdefghijkl', 30, 10, false, measure)).toEqual(['abcdef', 'ghijkl']);
    expect(wrapText('ab abcdefghijkl', 30, 10, false, measure)).toEqual(['ab', 'abcdef', 'ghijkl']);
    expect(wrapText('', 30, 10, false, measure)).toEqual(['']);
  });
});

describe('createLayout', () => {
  it('ensureSpace opens a new page with the page-start hook, but not on a fresh page', () => {
    const starts: number[] = [];
    const l = createLayout(measure, (next) => {
      starts.push(next.y);
      next.advance(20);
    });
    expect(l.ensureSpace(CONTENT_BOTTOM)).toBe(false);
    l.advance(100);
    expect(l.ensureSpace(CONTENT_BOTTOM)).toBe(true);
    expect(starts).toEqual([MARGIN]);
    expect(l.y).toBe(MARGIN + 20);
    expect(l.ensureSpace(CONTENT_BOTTOM)).toBe(false);
    expect(l.pages()).toHaveLength(2);
  });

  it('wrapped text continues on the next page line by line, right-aligned when asked', () => {
    const l = createLayout(measure);
    l.advance(CONTENT_BOTTOM - MARGIN - 20);
    l.addText('aaaa bbbb', STYLE, { width: 30 });
    const [one, two] = l.pages();
    expect(texts(one.ops)).toEqual(['aaaa']);
    expect(texts(two.ops)).toEqual(['bbbb']);
    const r = createLayout(measure);
    r.addText('ab', STYLE, { x: 100, width: 50, align: 'right' });
    expect(r.pages()[0].ops[0]).toMatchObject({ x: 140 });
  });

  it('a long table repeats its title and header, and never splits a row', () => {
    const l = createLayout(measure);
    l.table(spec(120));
    const pages = l.pages();
    expect(pages.length).toBeGreaterThan(1);
    expect(texts(pages[0].ops)).not.toContain('List (continued)');
    pages.slice(1).forEach((p) => {
      expect(texts(p.ops).slice(0, 3)).toEqual(['List (continued)', 'Medicine', 'Day']);
    });
    const all = pages.flatMap((p) => texts(p.ops)).filter((t) => t.startsWith('Row '));
    expect(all).toHaveLength(120);
    pages.forEach((p) =>
      p.ops.forEach((op) => {
        if (op.kind === 'line') expect(op.y1).toBeLessThanOrEqual(CONTENT_BOTTOM);
        if (op.kind === 'text') expect(op.y).toBeLessThanOrEqual(CONTENT_BOTTOM);
      }),
    );
    // Each row's two cells sit on the same page.
    pages.forEach((p) => {
      const rows = texts(p.ops).filter((t) => t.startsWith('Row ')).map((t) => t.slice(4));
      const numbers = texts(p.ops).filter((t) => /^\d+$/.test(t));
      expect(numbers).toEqual(rows);
    });
  });

  it('a table without a continued title repeats only the header; pages() is a copy', () => {
    const l = createLayout(measure);
    l.table(spec(120, false));
    const pages = l.pages();
    expect(texts(pages[1].ops).slice(0, 2)).toEqual(['Medicine', 'Day']);
    (pages[0].ops as PdfOp[]).length = 0;
    expect(l.pages()[0].ops.length).toBeGreaterThan(0);
  });
});

describe('withPageNumbers', () => {
  it('adds "Page n of m" at the bottom right of every page, inside the margins', () => {
    const numbered = withPageNumbers([{ ops: [] }, { ops: [] }], measure, { size: 8.5, color: '#555555' });
    expect(numbered.map((p) => texts(p.ops))).toEqual([['Page 1 of 2'], ['Page 2 of 2']]);
    const op = numbered[1].ops[0];
    if (op.kind !== 'text') throw new Error('expected text');
    expect(op.x + measure(op.text, op.size, false)).toBeCloseTo(A4.width - MARGIN);
    expect(op.y).toBeLessThanOrEqual(A4.height - MARGIN);
    expect(op.y).toBeGreaterThan(CONTENT_BOTTOM);
  });
});
