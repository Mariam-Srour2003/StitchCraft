import type { CellLattice, PaletteEntry } from '@hobbygrid/types';
import { latticeCellAt, latticeExtent, SQUARE_LATTICE } from '@hobbygrid/types';

import type { CellPosition } from '@app/domain/grid/cell';
import type { RenderMode } from '@app/domain/pattern/pattern-rules';

export type { CellPosition, RenderMode };

export interface GridTheme {
  /** Background painted behind an empty (unpainted) cell. */
  emptyCellFill: string;
  /** Background painted behind a painted cell in symbol/number mode, where the glyph itself carries the color. */
  paintedCellFill: string;
  gridLine: string;
  /** Every 10th grid line, per the spec's "bold every 10" guide requirement. */
  gridLineBold: string;
  /** Glyph color in symbol/number mode. */
  symbolText: string;
  /** Centre-line markers, so stitchers can start from the middle of the fabric. */
  centerLine: string;
  /** Overlay drawn on stitches marked done in stitching mode. */
  doneOverlay: string;
  /** Overlay drawn on other colors while one color is highlighted. */
  dimOverlay: string;
  /** Region outlines and numbers in paint-by-number mode. */
  regionLine: string;
  regionText: string;
  /**
   * Confetti heat map: a sequential scale (one hue, light to dark; brighter
   * on the dark theme), semi-transparent so the pattern shows through. One
   * entry per step of `CONFETTI_HEAT_THRESHOLDS`.
   */
  confettiHeat: readonly string[];
  /** Outline of the dot marking a lone stitch, and its fill. */
  confettiMark: string;
  confettiMarkFill: string;
  /** Outline around the area picked from the confetti list. */
  confettiFocus: string;
}

export const LIGHT_GRID_THEME: GridTheme = {
  emptyCellFill: '#f4f1ec',
  paintedCellFill: '#ffffff',
  gridLine: '#d8d2c8',
  gridLineBold: '#a39a8c',
  symbolText: '#2b2622',
  centerLine: '#d0453a',
  doneOverlay: 'rgba(30, 26, 22, 0.55)',
  dimOverlay: 'rgba(255, 255, 255, 0.78)',
  regionLine: '#3b3530',
  regionText: '#5a524b',
  confettiHeat: [
    'rgba(254, 178, 76, 0.30)',
    'rgba(253, 141, 60, 0.38)',
    'rgba(227, 26, 28, 0.44)',
    'rgba(128, 0, 38, 0.52)',
  ],
  confettiMark: '#1b1612',
  confettiMarkFill: '#ffffff',
  confettiFocus: '#1f5fbf',
};

export const DARK_GRID_THEME: GridTheme = {
  emptyCellFill: '#24211e',
  paintedCellFill: '#f2eee8',
  gridLine: '#3a3631',
  gridLineBold: '#6b645b',
  symbolText: '#f2eee8',
  centerLine: '#ff7a6b',
  doneOverlay: 'rgba(0, 0, 0, 0.6)',
  dimOverlay: 'rgba(20, 18, 16, 0.8)',
  regionLine: '#3b3530',
  regionText: '#5a524b',
  confettiHeat: [
    'rgba(255, 237, 160, 0.22)',
    'rgba(254, 204, 92, 0.32)',
    'rgba(253, 141, 60, 0.42)',
    'rgba(255, 80, 80, 0.52)',
  ],
  confettiMark: '#ffffff',
  confettiMarkFill: '#14110f',
  confettiFocus: '#7ab8ff',
};

/**
 * Lower bounds of each confetti heat step, as a share of a block's stitches
 * that are lone: any confetti at all, 5%, 15% and 30%.
 */
export const CONFETTI_HEAT_THRESHOLDS: readonly number[] = [0, 0.05, 0.15, 0.3];

/** Which heat step a block's confetti density falls in, or -1 for none (no tint). */
export function confettiHeatStep(density: number): number {
  if (!(density > 0)) return -1;
  let step = 0;
  for (let i = 1; i < CONFETTI_HEAT_THRESHOLDS.length; i++) {
    if (density >= CONFETTI_HEAT_THRESHOLDS[i]) step = i;
  }
  return step;
}

/** Grid lines are bold every 10th line (line index 0, 10, 20, ...), matching cross-stitch chart convention. */
export const BOLD_LINE_INTERVAL = 10;

export function isBoldGridLine(lineIndex: number, interval = BOLD_LINE_INTERVAL): boolean {
  return lineIndex % interval === 0;
}

/** Converts a zoom percentage (e.g. 100 = 1:1) into a pixel cell size, clamped to stay paintable/visible. */
export function cellSizeForZoom(baseCellSize: number, zoomPercent: number): number {
  const size = Math.round((baseCellSize * zoomPercent) / 100);
  return Math.max(2, size);
}

/**
 * The column a cell is drawn in when the view is mirrored left-right, or the
 * cell's own column when it isn't. Its own inverse: the same call maps a
 * drawn (on-screen) column back to the pattern's column.
 */
export function mirrorColumn(x: number, width: number, mirrored: boolean): number {
  return mirrored ? width - 1 - x : x;
}

/**
 * Mirrors a position measured in cells along the x axis - a grid line index,
 * a corner or a point inside a cell (e.g. 1.25) - rather than a whole column.
 * Also its own inverse.
 */
export function mirrorPointX(x: number, width: number, mirrored: boolean): number {
  return mirrored ? width - x : x;
}

/**
 * Maps a pointer position (in canvas-local pixels) to a grid cell, or null if
 * outside the grid bounds. With `mirrored`, the canvas shows the pattern
 * flipped left-right, so the column under the pointer is mapped back to the
 * pattern's own column. Pure so it's testable without a real canvas/DOM.
 * `cellSize` is a cell's height; with a `cellAspect` other than 1 (knit
 * stitches, wider than tall) a cell is `cellSize * cellAspect` wide.
 */
export function pixelToCell(
  px: number,
  py: number,
  cellSize: number,
  width: number,
  height: number,
  mirrored = false,
  cellAspect = 1,
): CellPosition | null {
  const screenX = Math.floor(px / (cellSize * cellAspect));
  const y = Math.floor(py / cellSize);
  if (screenX < 0 || y < 0 || screenX >= width || y >= height) return null;
  return { x: mirrorColumn(screenX, width, mirrored), y };
}

/**
 * Like `pixelToCell`, on any lattice: a staggered bead chart's beads are
 * `cellSize` wide and `cellSize x cellAspect` tall, every other column
 * (peyote) or row (brick) half a bead along. Null outside every bead.
 */
export function latticePixelToCell(
  px: number,
  py: number,
  cellSize: number,
  width: number,
  height: number,
  lattice: CellLattice = SQUARE_LATTICE,
): CellPosition | null {
  if (lattice === SQUARE_LATTICE) return pixelToCell(px, py, cellSize, width, height);
  return latticeCellAt(lattice, px / cellSize, py / cellSize, width, height);
}

/** The canvas size in CSS pixels for a grid on this lattice. */
export function latticeCanvasSize(
  cellSize: number,
  width: number,
  height: number,
  lattice: CellLattice = SQUARE_LATTICE,
): { width: number; height: number } {
  const extent = latticeExtent(lattice, width, height);
  return { width: extent.width * cellSize, height: extent.height * cellSize };
}

/** The glyph to draw for a cell in the given mode, or null when the mode doesn't draw text (block/x-stitch). */
export function glyphForMode(
  mode: RenderMode,
  paletteIndex: number,
  palette: readonly PaletteEntry[],
): string | null {
  if (paletteIndex < 0 || paletteIndex >= palette.length) return null;
  if (mode === 'symbol') return palette[paletteIndex].symbol;
  if (mode === 'number') return String(paletteIndex + 1);
  return null;
}

export function colorHexForCell(
  paletteIndex: number,
  palette: readonly PaletteEntry[],
): string | null {
  const entry = palette[paletteIndex];
  return entry ? entry.color.hex : null;
}
