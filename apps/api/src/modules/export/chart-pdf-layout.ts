/**
 * Page geometry for the tiled chart PDF, kept apart from pdfkit so the
 * maths can be tested on its own.
 *
 * A cell's shorter side is always `CELL_PT`; with a `cellAspect` other
 * than 1 (width / height, e.g. 1.4 for a knit stitch at 20 sts x 28 rows)
 * the other side grows to match, so the chart has the finished piece's
 * proportions. Square crafts (aspect 1) get exactly the 14 pt cells and
 * the cells per page the PDF has always used.
 */

export const PAGE_WIDTH = 612; // US Letter, points
export const PAGE_HEIGHT = 792;
export const PAGE_MARGIN = 36;
export const RULER_SIZE = 18;
export const TITLE_HEIGHT = 24;
export const CELL_PT = 14;

/** Grid area on a chart page, after margins, the row ruler and the title line. */
const GRID_WIDTH = PAGE_WIDTH - 2 * PAGE_MARGIN - RULER_SIZE;
const GRID_HEIGHT = PAGE_HEIGHT - 2 * PAGE_MARGIN - RULER_SIZE - TITLE_HEIGHT;

export interface ChartLayout {
  /** Cell width and height in points. */
  cellWidth: number;
  cellHeight: number;
  /** Whole cells that fit across / down one chart page. */
  cellsPerPageX: number;
  cellsPerPageY: number;
  /** Top-left corner of the grid on a chart page. */
  originX: number;
  originY: number;
}

export function chartLayout(cellAspect = 1): ChartLayout {
  const aspect = Number.isFinite(cellAspect) && cellAspect > 0 ? cellAspect : 1;
  const cellWidth = aspect >= 1 ? CELL_PT * aspect : CELL_PT;
  const cellHeight = aspect >= 1 ? CELL_PT : CELL_PT / aspect;
  return {
    cellWidth,
    cellHeight,
    cellsPerPageX: Math.max(1, Math.floor(GRID_WIDTH / cellWidth)),
    cellsPerPageY: Math.max(1, Math.floor(GRID_HEIGHT / cellHeight)),
    originX: PAGE_MARGIN + RULER_SIZE,
    originY: PAGE_MARGIN + TITLE_HEIGHT,
  };
}

/** Chart pages across and down for a `width` x `height` pattern (at least 1 x 1). */
export function chartPageCount(
  layout: ChartLayout,
  width: number,
  height: number,
): { tilesX: number; tilesY: number; total: number } {
  const tilesX = Math.max(1, Math.ceil(width / layout.cellsPerPageX));
  const tilesY = Math.max(1, Math.ceil(height / layout.cellsPerPageY));
  return { tilesX, tilesY, total: tilesX * tilesY };
}

/** Where cell (`col`, `row`), counted from the page's first cell, is drawn on the page. */
export function cellRect(
  layout: ChartLayout,
  col: number,
  row: number,
): { x: number; y: number; width: number; height: number } {
  return {
    x: layout.originX + col * layout.cellWidth,
    y: layout.originY + row * layout.cellHeight,
    width: layout.cellWidth,
    height: layout.cellHeight,
  };
}

/** Font size for a cell's symbol: scaled to the cell's shorter side (7 pt in a 14 pt cell). */
export function symbolFontSize(layout: ChartLayout): number {
  return Math.min(layout.cellWidth, layout.cellHeight) / 2;
}
