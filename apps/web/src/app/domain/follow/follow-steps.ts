import { colorLetter, wordChartLayoutFor, writtenInstructions } from '@hobbygrid/color';
import type { KnitMethod, Pattern } from '@hobbygrid/types';
import { EMPTY_CELL, formatWordChartRow, wordChart } from '@hobbygrid/types';

/** One step of follow mode: a row, round, diagonal or line of a word chart. */
export interface FollowStep {
  /** "Row 12 (RS)", "Round 3", "Row 2 (L→R)": the step and which way it runs. */
  title: string;
  /** What to do, as written instructions say it: "4 A, 2 B". */
  text: string;
  /** The colours the step uses, in order, for the colour chips (null = gap). */
  colors: (number | null)[];
  /**
   * The chart cells this step works, for marking them done. Null when the
   * step can't be tied to whole cells (peyote and brick word charts), so
   * follow mode counts it on its own.
   */
  cells: readonly (readonly [number, number])[] | null;
}

export interface FollowPlan {
  /** "Row" or "Round": what a step is called. */
  unit: string;
  /** How to read the steps, from the written instructions. */
  notes: string[];
  steps: FollowStep[];
}

type Grid = readonly Int16Array[];

/** The painted cells of row `y`; empty cells need no work. */
function rowCells(grid: Grid, width: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  const row = grid[y];
  for (let x = 0; x < width; x++) if ((row?.[x] ?? EMPTY_CELL) >= 0) out.push([x, y]);
  return out;
}

/** "3 A, 1 blank, 2 B": a row's colour runs, left to right. */
function runText(
  row: ArrayLike<number>,
  width: number,
): { text: string; colors: (number | null)[] } {
  const runs: { color: number | null; count: number }[] = [];
  for (let x = 0; x < width; x++) {
    const v = row[x] ?? EMPTY_CELL;
    const color = v >= 0 ? v : null;
    const last = runs[runs.length - 1];
    if (last && last.color === color) last.count++;
    else runs.push({ color, count: 1 });
  }
  return {
    text: runs
      .map((r) => (r.color === null ? `${r.count} blank` : `${r.count} ${colorLetter(r.color)}`))
      .join(', '),
    colors: runs.map((r) => r.color),
  };
}

/**
 * The pattern as a list of steps to work one at a time (follow mode):
 *
 * - knitting and crochet (rows, rounds, C2C diagonals, filet) and alpha
 *   bracelets: their written instructions, each line tied to its cells;
 * - loom: the word chart, row by row from the top; peyote and brick: the
 *   word chart's lines, counted but not tied to cells;
 * - everything else (cross stitch, diamonds, fuse beads, mosaics...): the
 *   chart row by row from the top, as colour runs, empty rows skipped.
 */
export function followSteps(
  pattern: Pick<Pattern, 'type' | 'meta' | 'width' | 'height'>,
  grid: Grid,
  method: KnitMethod = 'flat',
): FollowPlan {
  const { width, height } = pattern;
  const written = writtenInstructions(pattern.type, grid, method);
  if (written) {
    const layout = written.title.startsWith('Corner to corner')
      ? 'diagonals'
      : written.title.startsWith('Alpha')
        ? 'top-down'
        : 'bottom-up';
    // C2C calls its diagonals rows too.
    const unit = written.method === 'round' ? 'Round' : 'Row';
    return {
      unit,
      notes: written.notes,
      steps: written.lines.map((line) => ({
        ...splitLine(line.text, `${unit} ${line.row}`),
        colors: line.colors,
        cells:
          layout === 'diagonals'
            ? diagonalCells(grid, width, height, line.row)
            : layout === 'top-down'
              ? rowCells(grid, width, line.row - 1)
              : rowCells(grid, width, height - line.row),
      })),
    };
  }

  const beadLayout = wordChartLayoutFor(pattern.type, pattern.meta);
  if (beadLayout) {
    const rows = wordChart(grid, width, height, beadLayout);
    return {
      unit: 'Row',
      notes: [],
      steps: rows.map((row) => ({
        ...splitLine(formatWordChartRow(row), row.label),
        colors: row.runs.map((r) => (r.paletteIndex >= 0 ? r.paletteIndex : null)),
        cells: beadLayout === 'loom' ? rowCells(grid, width, row.rows[0] - 1) : null,
      })),
    };
  }

  const steps: FollowStep[] = [];
  for (let y = 0; y < height; y++) {
    const cells = rowCells(grid, width, y);
    if (cells.length === 0) continue;
    const { text, colors } = runText(grid[y], width);
    steps.push({ title: `Row ${y + 1}`, text, colors, cells });
  }
  return {
    unit: 'Row',
    notes: ['Row 1 is the top of the chart; each row reads left to right. Empty rows are skipped.'],
    steps,
  };
}

/**
 * "Row 3 (RS): 4 A, 2 B" → title "Row 3 (RS)" (direction kept) and text
 * "4 A, 2 B". Lines without a "label:" prefix keep `fallback` as the title.
 */
function splitLine(line: string, fallback: string): { title: string; text: string } {
  const match = /^([^:]{1,40}):\s*(.*)$/s.exec(line);
  return match ? { title: match[1], text: match[2] } : { title: fallback, text: line };
}

/**
 * C2C diagonal `d` (1 = the bottom-right corner tile): the cells whose
 * distance from that corner, across plus up, is d - 1.
 */
function diagonalCells(grid: Grid, width: number, height: number, d: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < height; y++) {
    const x = width - 1 - (d - 1 - (height - 1 - y));
    if (x >= 0 && x < width && (grid[y]?.[x] ?? EMPTY_CELL) >= 0) out.push([x, y]);
  }
  return out;
}

/** Whether every cell of a step is marked done. */
export function stepDone(step: FollowStep, progress: readonly ArrayLike<number>[]): boolean {
  return !!step.cells?.length && step.cells.every(([x, y]) => progress[y]?.[x] === 1);
}

/**
 * The step to work next: the first not yet done. Steps tied to cells are
 * done when all their cells are; the rest count as done below `counted`
 * (follow mode's own count, kept on the device).
 */
export function currentStep(
  steps: readonly FollowStep[],
  progress: readonly ArrayLike<number>[],
  counted: number,
): number {
  const index = steps.findIndex((step, i) =>
    step.cells?.length ? !stepDone(step, progress) : i >= counted,
  );
  return index === -1 ? steps.length : index;
}
