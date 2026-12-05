import { cellsPerRow, periodGridLayout, PERIOD_TABLE_FROM } from './period-grid-layout';

describe('periodGridLayout (it-19 D11)', () => {
  it('is a table from 560 effective width, stacked below', () => {
    expect(PERIOD_TABLE_FROM).toBe(560);
    expect(periodGridLayout(800)).toBe('table');
    expect(periodGridLayout(560)).toBe('table');
    expect(periodGridLayout(559)).toBe('stacked');
    expect(periodGridLayout(296)).toBe('stacked');
  });
});

describe('cellsPerRow', () => {
  it('keeps all seven days on one line when they fit', () => {
    // A 360 dp phone: the card's inner width is 296.
    expect(cellsPerRow(296, 36, 4, 7)).toBe(7);
  });

  it('splits evenly when they do not fit (4 + 3, never 6 + 1)', () => {
    expect(cellsPerRow(296, 36 * 1.15, 4, 7)).toBe(4);
  });

  it('uses more lines when only two or three fit', () => {
    expect(cellsPerRow(296, 36 * 2, 4, 7)).toBe(3);
    expect(cellsPerRow(160, 72, 4, 7)).toBe(2);
  });

  it('is at least one on a very narrow card', () => {
    expect(cellsPerRow(10, 72, 4, 7)).toBe(1);
    expect(cellsPerRow(0, 36, 4, 7)).toBe(1);
  });
});
