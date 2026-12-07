import type { Rgb } from '@hobbygrid/types';
import { EMPTY_CELL } from '@hobbygrid/types';

import { colorLetter, type StitchRun } from '../knitting/colorwork';

/**
 * Crochet colourwork helpers: corner-to-corner (C2C) diagonals and filet
 * crochet (filled blocks and open mesh). All pure, like the knitting
 * helpers, so they run in the browser and on the server alike.
 *
 * Grids are top-to-bottom (`rows[0]` is the top of the chart); crochet
 * starts at the bottom, so row 1 is always at the bottom of the chart.
 */

type GridRow = Int16Array | readonly number[];

// --- corner-to-corner --------------------------------------------------------

/**
 * Which way a C2C row reads along its diagonal: ↗ from its bottom-left end
 * to its top-right end, ↙ back the other way. Rows alternate, odd rows ↗.
 */
export type C2cDirection = '↗' | '↙';

/**
 * How a C2C row changes from the one before: wider at both ends (increase),
 * narrower at both (decrease), or, on a rectangle once the short side is
 * reached, wider at one end and narrower at the other.
 */
export type C2cPhase =
  'increase' | 'decrease' | 'increase bottom, decrease top' | 'increase right, decrease left';

export interface DiagonalInstruction {
  /** C2C row number: 1 is the single tile in the bottom-right corner. */
  row: number;
  direction: C2cDirection;
  phase: C2cPhase;
  /** The row's tiles as grid cells (0 = left / top), in working order. */
  cells: { x: number; y: number }[];
  /** Consecutive tiles in one colour, in working order; null colour = empty cell. */
  runs: StitchRun[];
  /** E.g. "Row 5 (↗, increase): 2 A, 1 B, 2 A". */
  text: string;
}

/** Tiles on C2C diagonal `k` (0 = the corner), counted from the bottom-right. */
function diagonalLength(k: number, width: number, height: number): number {
  if (k < 0 || k > width + height - 2) return 0;
  return Math.min(k, width - 1) - Math.max(0, k - (height - 1)) + 1;
}

/**
 * The bottom-left end of each C2C diagonal, where a chart prints its row
 * number: along the bottom edge for the first `width` rows, then up the left
 * edge.
 */
export function c2cRowStarts(
  width: number,
  height: number,
): { row: number; x: number; y: number }[] {
  const out: { row: number; x: number; y: number }[] = [];
  if (width <= 0 || height <= 0) return out;
  for (let k = 0; k <= width + height - 2; k++) {
    const j = Math.max(0, k - (width - 1));
    out.push({ row: k + 1, x: width - 1 - (k - j), y: height - 1 - j });
  }
  return out;
}

/**
 * Corner-to-corner written instructions, diagonal by diagonal from the
 * bottom-right corner: row 1 is one tile, each row adds a tile until the
 * widest diagonal, then (on a rectangle, after a run of rows that increase
 * at one edge and decrease at the other) each row loses one. Odd rows read
 * ↗, even rows ↙, as the work turns at the end of each row. Consecutive
 * tiles in one colour are grouped ("2 A").
 */
export function c2cInstructions(
  rows: readonly GridRow[],
  label: (color: number) => string = colorLetter,
): DiagonalInstruction[] {
  const height = rows.length;
  const width = height > 0 ? rows[0].length : 0;
  const out: DiagonalInstruction[] = [];
  if (width === 0) return out;
  for (let k = 0; k <= width + height - 2; k++) {
    const row = k + 1;
    const direction: C2cDirection = row % 2 === 1 ? '↗' : '↙';
    // ↗ order: from the end nearest the bottom edge (j = rows up from the bottom).
    const cells: { x: number; y: number }[] = [];
    for (let j = Math.max(0, k - (width - 1)); j <= Math.min(k, height - 1); j++) {
      cells.push({ x: width - 1 - (k - j), y: height - 1 - j });
    }
    if (direction === '↙') cells.reverse();

    const length = diagonalLength(k, width, height);
    const before = diagonalLength(k - 1, width, height);
    const phase: C2cPhase =
      k === 0 || length > before
        ? 'increase'
        : length < before
          ? 'decrease'
          : width > height
            ? 'increase bottom, decrease top'
            : 'increase right, decrease left';

    const runs: StitchRun[] = [];
    for (const { x, y } of cells) {
      const value = rows[y][x];
      const color = value === EMPTY_CELL ? null : value;
      const last = runs[runs.length - 1];
      if (last && last.color === color) last.count++;
      else runs.push({ color, count: 1 });
    }
    const steps = runs.map((r) => `${r.count} ${r.color === null ? 'no tile' : label(r.color)}`);
    out.push({
      row,
      direction,
      phase,
      cells,
      runs,
      text: `Row ${row} (${direction}, ${phase}): ${steps.join(', ')}`,
    });
  }
  return out;
}

// --- filet ---------------------------------------------------------------------

/** A stretch of filled blocks or open mesh, in working order. */
export interface MeshRun {
  filled: boolean;
  count: number;
}

export interface MeshInstruction {
  /** Row number, 1 = bottom of the chart. */
  row: number;
  /** Grid row (0 = top). */
  y: number;
  side: 'RS' | 'WS';
  direction: 'right-to-left' | 'left-to-right';
  runs: MeshRun[];
  /** E.g. "Row 2 (WS): 3 open, 2 filled, 3 open". */
  text: string;
}

/**
 * Filet crochet written instructions: each row as runs of open mesh and
 * filled blocks. Filet is worked flat, turning at each end, so odd (RS) rows
 * read right to left and even (WS) rows left to right, row 1 at the bottom.
 * Any colour counts as a filled block; empty cells are open mesh.
 */
export function filetInstructions(rows: readonly GridRow[]): MeshInstruction[] {
  const height = rows.length;
  const out: MeshInstruction[] = [];
  for (let n = 1; n <= height; n++) {
    const y = height - n;
    const row = rows[y];
    const side = n % 2 === 1 ? 'RS' : 'WS';
    const direction = side === 'RS' ? 'right-to-left' : 'left-to-right';
    const runs: MeshRun[] = [];
    for (let i = 0; i < row.length; i++) {
      const x = direction === 'right-to-left' ? row.length - 1 - i : i;
      const filled = row[x] !== EMPTY_CELL;
      const last = runs[runs.length - 1];
      if (last && last.filled === filled) last.count++;
      else runs.push({ filled, count: 1 });
    }
    const steps = runs.map((r) => `${r.count} ${r.filled ? 'filled' : 'open'}`);
    out.push({ row: n, y, side, direction, runs, text: `Row ${n} (${side}): ${steps.join(', ')}` });
  }
  return out;
}

/** Perceived brightness 0-255 (ITU-R BT.601 luma weights). */
export function luma({ r, g, b }: Rgb): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Otsu's method: the brightness cut-off that best splits the values into a
 * dark and a light class (maximum between-class variance). Values below the
 * returned cut-off are dark. When several cut-offs split equally well (a
 * gap between two clusters) it takes the middle of the gap; when every
 * value is the same there is nothing to split and it returns 128.
 */
export function otsuThreshold(values: readonly number[]): number {
  const histogram = new Array<number>(256).fill(0);
  for (const v of values) histogram[Math.max(0, Math.min(255, Math.round(v)))]++;
  const total = values.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * histogram[i];

  let weightDark = 0;
  let sumDark = 0;
  let best = 0;
  let firstBest = -1;
  let lastBest = -1;
  // Cut-off t: dark = values < t, for t = 1..255.
  for (let t = 1; t < 256; t++) {
    weightDark += histogram[t - 1];
    sumDark += (t - 1) * histogram[t - 1];
    const weightLight = total - weightDark;
    if (weightDark === 0 || weightLight === 0) continue;
    const meanDark = sumDark / weightDark;
    const meanLight = (sumAll - sumDark) / weightLight;
    const between = weightDark * weightLight * (meanDark - meanLight) ** 2;
    if (between > best + 1e-9) {
      best = between;
      firstBest = t;
      lastBest = t;
    } else if (Math.abs(between - best) <= 1e-9 && firstBest >= 0) {
      lastBest = t;
    }
  }
  return firstBest < 0 ? 128 : Math.round((firstBest + lastBest) / 2);
}

/**
 * Two-level (filet) grid from pixels: cells darker than the cut-off become
 * filled blocks (palette index 0), the rest open mesh (empty cells). With
 * no cut-off, Otsu's method picks one from the picture.
 */
export function twoLevelRows(
  pixels: readonly Rgb[],
  width: number,
  height: number,
  cutoff?: number,
): { rows: Int16Array[]; cutoff: number } {
  const brightness = pixels.map(luma);
  const threshold = cutoff ?? otsuThreshold(brightness);
  const rows: Int16Array[] = [];
  for (let y = 0; y < height; y++) {
    const row = new Int16Array(width);
    for (let x = 0; x < width; x++) {
      row[x] = brightness[y * width + x] < threshold ? 0 : EMPTY_CELL;
    }
    rows.push(row);
  }
  return { rows, cutoff: threshold };
}
