import type { EncodedRow } from '@hobbygrid/types';
import { decodeGrid, EMPTY_CELL } from '@hobbygrid/types';

/**
 * Machine embroidery from a cross-stitch chart.
 *
 * Coordinates are in 0.1 mm, the unit embroidery formats use, with x to the
 * right and y downwards (chart orientation). Writers flip y where their
 * format counts upwards.
 */

/** One step of the needle: sew to a point, move there without sewing, or stop for the next thread. */
export type EmbroideryCommand =
  | { kind: 'stitch'; x: number; y: number }
  | { kind: 'jump'; x: number; y: number }
  | { kind: 'color-change' };

export interface EmbroideryBlock {
  /** Palette index whose cells this block sews. */
  paletteIndex: number;
  /** Crosses sewn in this block. */
  cells: number;
}

export interface EmbroideryPlan {
  /** Everything the machine does, in order, starting at the origin (0, 0). */
  commands: EmbroideryCommand[];
  /** One block per thread, in sewing order. Thread changes happen between blocks. */
  blocks: EmbroideryBlock[];
  /** Side of one cell in 0.1 mm. */
  cellSize: number;
  /** Finished design size in 0.1 mm. */
  width: number;
  height: number;
}

export interface EmbroideryPlanInput {
  width: number;
  height: number;
  grid: EncodedRow[];
}

/** 25.4 mm per inch: a 14-count cell is 1.81 mm, a 10-count cell 2.54 mm. */
export function cellSizeForFabricCount(fabricCount: number): number {
  return Math.round(254 / fabricCount);
}

/**
 * Plans every full cross, one thread at a time (palette order, skipping
 * unused colours), row by row from the top. Within a row, each run of
 * neighbouring cells in the same colour is sewn the way machine
 * cross-stitch fills usually are: a pass left to right laying the "/" legs,
 * then a pass back laying the "\" legs, so every cross ends with its top
 * leg the same way. Between legs the needle runs along the shared cell
 * edge, where the stitch sits under the neighbouring crosses. Runs are
 * joined by jumps; rows alternate direction to keep jumps short.
 *
 * Half, quarter and backstitches are not included.
 */
export function planCrossStitches(input: EmbroideryPlanInput, cellSize: number): EmbroideryPlan {
  if (!Number.isInteger(cellSize) || cellSize < 1) {
    throw new RangeError('cellSize must be a positive whole number of 0.1 mm');
  }
  const rows = decodeGrid(input.grid, input.width);
  const counts = new Map<number, number>();
  for (const row of rows) {
    for (const cell of row) {
      if (cell !== EMPTY_CELL) counts.set(cell, (counts.get(cell) ?? 0) + 1);
    }
  }
  const order = [...counts.keys()].sort((a, b) => a - b);

  const commands: EmbroideryCommand[] = [];
  let at = { x: 0, y: 0 };
  const moveTo = (x: number, y: number): void => {
    if (x !== at.x || y !== at.y) commands.push({ kind: 'jump', x, y });
    at = { x, y };
  };
  const sewTo = (x: number, y: number): void => {
    commands.push({ kind: 'stitch', x, y });
    at = { x, y };
  };

  order.forEach((paletteIndex, blockNo) => {
    if (blockNo > 0) commands.push({ kind: 'color-change' });
    let rightwards = true;
    rows.forEach((row, r) => {
      const runs = runsOf(row, paletteIndex);
      if (runs.length === 0) return;
      const ordered = rightwards ? runs : [...runs].reverse();
      for (const [start, end] of ordered) sewRun(start, end, r, cellSize, moveTo, sewTo);
      rightwards = !rightwards;
    });
  });

  return {
    commands,
    blocks: order.map((paletteIndex) => ({ paletteIndex, cells: counts.get(paletteIndex) ?? 0 })),
    cellSize,
    width: input.width * cellSize,
    height: input.height * cellSize,
  };
}

/** [first, last] column of each run of `index` in a row. */
function runsOf(row: Int16Array, index: number): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  let start = -1;
  for (let c = 0; c <= row.length; c++) {
    const hit = c < row.length && row[c] === index;
    if (hit && start < 0) start = c;
    if (!hit && start >= 0) {
      runs.push([start, c - 1]);
      start = -1;
    }
  }
  return runs;
}

/**
 * Cells start..end of row r. Out: bottom-left → top-right ("/"), down the
 * shared edge, next "/". Back: bottom-right → top-left ("\"), down the edge,
 * next "\". Ends at the bottom-left of the first cell.
 */
function sewRun(
  start: number,
  end: number,
  r: number,
  s: number,
  moveTo: (x: number, y: number) => void,
  sewTo: (x: number, y: number) => void,
): void {
  const top = r * s;
  const bottom = top + s;
  moveTo(start * s, bottom);
  for (let c = start; c <= end; c++) {
    sewTo((c + 1) * s, top);
    sewTo((c + 1) * s, bottom);
  }
  for (let c = end; c >= start; c--) {
    sewTo(c * s, top);
    sewTo(c * s, bottom);
  }
}

/** Total thread drawn as stitches (not jumps), in 0.1 mm, per block. */
export function stitchedLength(plan: EmbroideryPlan): number[] {
  const lengths = plan.blocks.map(() => 0);
  let block = 0;
  let x = 0;
  let y = 0;
  for (const command of plan.commands) {
    if (command.kind === 'color-change') {
      block++;
      continue;
    }
    if (command.kind === 'stitch') lengths[block] += Math.hypot(command.x - x, command.y - y);
    x = command.x;
    y = command.y;
  }
  return lengths;
}
