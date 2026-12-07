import { cellRect, chartLayout, chartPageCount, symbolFontSize } from './chart-pdf-layout';

describe('chartLayout', () => {
  it('square cells: the 14 pt cells and 37 x 48 cells per page the PDF has always used', () => {
    // The constants the generator used before cells could be non-square:
    // floor((612 - 72 - 18) / 14) and floor((792 - 72 - 18 - 24) / 14).
    const layout = chartLayout(1);
    expect(layout).toEqual({
      cellWidth: 14,
      cellHeight: 14,
      cellsPerPageX: Math.floor((612 - 2 * 36 - 18) / 14),
      cellsPerPageY: Math.floor((792 - 2 * 36 - 18 - 24) / 14),
      originX: 54,
      originY: 60,
    });
    expect(layout.cellsPerPageX).toBe(37);
    expect(layout.cellsPerPageY).toBe(48);
    expect(chartLayout()).toEqual(layout);
  });

  it('knit cells (aspect 1.4): 14 pt tall, 19.6 pt wide, fewer columns per page', () => {
    const layout = chartLayout(1.4);
    expect(layout.cellHeight).toBe(14);
    expect(layout.cellWidth).toBeCloseTo(19.6);
    expect(layout.cellWidth / layout.cellHeight).toBeCloseTo(1.4);
    expect(layout.cellsPerPageX).toBe(Math.floor(522 / 19.6)); // 26
    expect(layout.cellsPerPageY).toBe(48);
  });

  it('cells taller than wide keep the 14 pt short side as their width', () => {
    const layout = chartLayout(0.5);
    expect(layout.cellWidth).toBe(14);
    expect(layout.cellHeight).toBe(28);
    expect(layout.cellsPerPageY).toBe(Math.floor(678 / 28));
  });

  it('falls back to square cells for a nonsense aspect', () => {
    expect(chartLayout(0)).toEqual(chartLayout(1));
    expect(chartLayout(Number.NaN)).toEqual(chartLayout(1));
  });
});

describe('chartPageCount', () => {
  it('square: same page counts as before', () => {
    const layout = chartLayout(1);
    expect(chartPageCount(layout, 4, 4)).toEqual({ tilesX: 1, tilesY: 1, total: 1 });
    expect(chartPageCount(layout, 37, 48)).toEqual({ tilesX: 1, tilesY: 1, total: 1 });
    expect(chartPageCount(layout, 38, 48)).toEqual({ tilesX: 2, tilesY: 1, total: 2 });
    expect(chartPageCount(layout, 60, 60)).toEqual({ tilesX: 2, tilesY: 2, total: 4 });
    expect(chartPageCount(layout, 0, 0)).toEqual({ tilesX: 1, tilesY: 1, total: 1 });
  });

  it('aspect 1.4: wider cells need more pages across', () => {
    const layout = chartLayout(1.4);
    expect(chartPageCount(layout, 26, 48).total).toBe(1);
    expect(chartPageCount(layout, 60, 60)).toEqual({ tilesX: 3, tilesY: 2, total: 6 });
  });
});

describe('cellRect', () => {
  it('aspect 1: 14 pt squares from the grid origin', () => {
    const layout = chartLayout(1);
    expect(cellRect(layout, 0, 0)).toEqual({ x: 54, y: 60, width: 14, height: 14 });
    expect(cellRect(layout, 3, 2)).toEqual({ x: 54 + 42, y: 60 + 28, width: 14, height: 14 });
  });

  it('aspect 1.4: 19.6 x 14 pt cells', () => {
    const layout = chartLayout(1.4);
    const rect = cellRect(layout, 3, 2);
    expect(rect.x).toBeCloseTo(54 + 3 * 19.6);
    expect(rect.y).toBe(60 + 28);
    expect(rect.width).toBeCloseTo(19.6);
    expect(rect.height).toBe(14);
  });
});

describe('symbolFontSize', () => {
  it('scales to the shorter side: 7 pt for square and 1.4 cells alike', () => {
    expect(symbolFontSize(chartLayout(1))).toBe(7);
    expect(symbolFontSize(chartLayout(1.4))).toBe(7);
    expect(symbolFontSize(chartLayout(0.5))).toBe(7);
  });
});
