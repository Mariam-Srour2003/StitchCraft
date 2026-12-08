import { EMPTY_CELL } from '../models/grid';
import type { LatticeOffset } from './offset-lattice';

/** A run of same-coloured beads in a word chart; `paletteIndex` -1 is a gap (no bead). */
export interface WordChartRun {
  paletteIndex: number;
  count: number;
}

export interface WordChartRow {
  /** "Row 1&2" for the strung start of peyote, "Row 7" otherwise. */
  label: string;
  /** Worked rows this line covers (two for the peyote start). */
  rows: number[];
  direction: 'ltr' | 'rtl';
  runs: WordChartRun[];
  /** Beads picked up on this line (gaps not counted). */
  beads: number;
  /** Rows 1 and 2 of flat peyote are strung together before stitching. */
  strung: boolean;
}

/** Letters for bead colours in word charts: A..Z, then AA, AB, ... */
export function beadLetter(index: number): string {
  let n = index;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}

/**
 * The reading order for a staggered bead chart, as a word chart.
 *
 * Peyote (`columns`, odd columns half a bead lower), flat even-count,
 * worked from the top of the chart: each worked row is every other bead
 * across. Rows 1 and 2 are picked up together as one string - the top bead
 * of every column, left to right (1-drop: one bead per stitch from then on).
 * Row 3 then adds a bead between each pair, right to left, into the even
 * columns' second bead; row 4 left to right into the odd columns; and so on,
 * turning at each edge.
 *
 * Brick (`rows`, odd rows half a bead to the right): row 1 is the ladder
 * row, left to right; each following row is worked back the other way.
 */
export function wordChart(
  grid: readonly ArrayLike<number>[],
  width: number,
  height: number,
  offset: Exclude<LatticeOffset, 'none'>,
): WordChartRow[] {
  const rows: WordChartRow[] = [];
  if (width <= 0 || height <= 0) return rows;
  const line = (
    label: string,
    numbers: number[],
    direction: 'ltr' | 'rtl',
    cells: number[],
    strung = false,
  ) => {
    const ordered = direction === 'ltr' ? cells : [...cells].reverse();
    const runs = toRuns(ordered);
    const beads = ordered.filter((v) => v !== EMPTY_CELL).length;
    rows.push({ label, rows: numbers, direction, runs, beads, strung });
  };

  if (offset === 'rows') {
    for (let y = 0; y < height; y++) {
      line(`Row ${y + 1}`, [y + 1], y % 2 === 0 ? 'ltr' : 'rtl', Array.from(grid[y]));
    }
    return rows;
  }

  // Peyote. Grid row 0, read left to right, is rows 1 and 2 strung together:
  // even columns' top beads are row 1, odd columns' (half a bead lower) row 2.
  line(width > 1 ? 'Row 1&2' : 'Row 1', width > 1 ? [1, 2] : [1], 'ltr', Array.from(grid[0]), true);
  for (let y = 1; y < height; y++) {
    const evens: number[] = [];
    const odds: number[] = [];
    for (let x = 0; x < width; x++) (x % 2 === 0 ? evens : odds).push(grid[y][x]);
    const evenRow = 2 * y + 1;
    line(`Row ${evenRow}`, [evenRow], 'rtl', evens);
    if (odds.length > 0) line(`Row ${evenRow + 1}`, [evenRow + 1], 'ltr', odds);
  }
  return rows;
}

function toRuns(cells: readonly number[]): WordChartRun[] {
  const runs: WordChartRun[] = [];
  for (const raw of cells) {
    const value = raw < 0 ? EMPTY_CELL : raw;
    const last = runs[runs.length - 1];
    if (last && last.paletteIndex === value) last.count++;
    else runs.push({ paletteIndex: value, count: 1 });
  }
  return runs;
}

/**
 * One word-chart line, e.g. "Row 1&2 (L→R): 3 A, 2 B". `ascii` spells the
 * direction "L-R"/"R-L" for fonts without arrows (the PDF's standard fonts).
 */
export function formatWordChartRow(row: WordChartRow, options: { ascii?: boolean } = {}): string {
  const arrow = options.ascii ? '-' : '→';
  const direction = row.direction === 'ltr' ? `L${arrow}R` : `R${arrow}L`;
  const runs = row.runs
    .map((run) => `${run.count} ${run.paletteIndex < 0 ? 'skip' : beadLetter(run.paletteIndex)}`)
    .join(', ');
  return `${row.label} (${direction}): ${runs}`;
}
