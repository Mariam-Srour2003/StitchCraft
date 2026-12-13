import { EMPTY_CELL } from '../models/grid';
import { isStrayStitch } from './stray-stitches';

/** Default side of a density block, in cells - matches the chart's bold 10-cell guides. */
export const CONFETTI_BLOCK_SIZE = 10;

/** How many of the worst blocks `confettiMap` reports. */
export const CONFETTI_WORST_BLOCKS = 5;

/** One square area of the chart and how much confetti it holds. */
export interface ConfettiBlock {
  /** First column and row of the block (0-based cells). */
  x: number;
  y: number;
  /** Size in cells; smaller than the block size along the right and bottom edges. */
  width: number;
  height: number;
  /** Lone (confetti) stitches in the block. */
  count: number;
  /** Stitched (non-empty) cells in the block. */
  stitches: number;
  /** count / stitches: the share of the block's stitches that are lone; 0 with no stitches. */
  density: number;
}

export interface ConfettiMap {
  width: number;
  height: number;
  blockSize: number;
  /** Blocks across and down. */
  blockColumns: number;
  blockRows: number;
  /** One flag per cell, row-major (`y * width + x`): 1 for a lone stitch. */
  lone: Uint8Array;
  /** Every block, row-major (`by * blockColumns + bx`). */
  blocks: ConfettiBlock[];
  /** Lone stitches in the whole chart. */
  count: number;
  /** Stitched cells in the whole chart. */
  stitches: number;
  /** count / stitches; 0 for an empty chart. */
  share: number;
  /** Up to 5 blocks with the most lone stitches, worst first (ties: higher density, then reading order). */
  worst: ConfettiBlock[];
}

/**
 * Where a chart's "confetti" is: single stitches with no neighbour of their
 * own colour (the same rule as the Tidy clean-up, `isStrayStitch`), each of
 * which costs a thread change. Returns a flag per cell, a density per
 * `blockSize` square (partial blocks along the right and bottom edges are
 * measured against the cells they really have), the totals, and the worst
 * blocks so the editor can point at them.
 *
 * One pass over the grid with no allocation per cell, so it stays cheap
 * enough to recompute on every edit of a 300x300 pattern.
 */
export function confettiMap(
  rows: readonly ArrayLike<number>[],
  width: number,
  height: number,
  blockSize = CONFETTI_BLOCK_SIZE,
): ConfettiMap {
  const size = Math.max(1, Math.floor(blockSize));
  const blockColumns = Math.ceil(width / size);
  const blockRows = Math.ceil(height / size);
  const blockCounts = new Int32Array(blockColumns * blockRows);
  const blockStitches = new Int32Array(blockColumns * blockRows);
  const lone = new Uint8Array(width * height);
  let count = 0;
  let stitches = 0;

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (!row) continue;
    const blockRowStart = ((y / size) | 0) * blockColumns;
    const last = width < row.length ? width : row.length;
    for (let x = 0; x < last; x++) {
      if (row[x] === EMPTY_CELL) continue;
      const block = blockRowStart + ((x / size) | 0);
      blockStitches[block]++;
      stitches++;
      if (isStrayStitch(rows, x, y)) {
        lone[y * width + x] = 1;
        blockCounts[block]++;
        count++;
      }
    }
  }

  const blocks: ConfettiBlock[] = new Array(blockColumns * blockRows);
  for (let by = 0; by < blockRows; by++) {
    for (let bx = 0; bx < blockColumns; bx++) {
      const i = by * blockColumns + bx;
      const x = bx * size;
      const y = by * size;
      const blockCount = blockCounts[i];
      const blockStitchCount = blockStitches[i];
      blocks[i] = {
        x,
        y,
        width: Math.min(size, width - x),
        height: Math.min(size, height - y),
        count: blockCount,
        stitches: blockStitchCount,
        density: blockStitchCount === 0 ? 0 : blockCount / blockStitchCount,
      };
    }
  }

  const worst = blocks
    .filter((block) => block.count > 0)
    .sort((a, b) => b.count - a.count || b.density - a.density || a.y - b.y || a.x - b.x)
    .slice(0, CONFETTI_WORST_BLOCKS);

  return {
    width,
    height,
    blockSize: size,
    blockColumns,
    blockRows,
    lone,
    blocks,
    count,
    stitches,
    share: stitches === 0 ? 0 : count / stitches,
    worst,
  };
}
