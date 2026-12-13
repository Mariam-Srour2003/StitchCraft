import { EMPTY_CELL } from '../models/grid';
import type { LatticeOffset } from './offset-lattice';

/**
 * How a word chart reads the grid: peyote (`columns`, every other column
 * half a bead lower), brick (`rows`, every other row half a bead along) or
 * loom (#59): a plain grid woven one whole row at a time.
 */
export type WordChartLayout = Exclude<LatticeOffset, 'none'> | 'loom';

/** Warp threads a loom needs for a design this many beads wide: one between and beside each bead. */
export function loomWarpThreads(width: number): number {
  return width > 0 ? width + 1 : 0;
}

/** The introduction to a loom word chart. */
export function loomIntro(width: number): string {
  return (
    `Loom: string ${loomWarpThreads(width)} warp threads, one more than the ${width} beads across. ` +
    'For each row, pick up its beads left to right, push them up between the warps from below, ' +
    'then pass the needle back through them above the warps. Work from the top of the chart.'
  );
}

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
  /**
   * Odd-count peyote: the row's last bead sits at the right edge with no
   * bead to stitch into, so the row ends with a turn that locks it (see
   * `ODD_COUNT_TURNS`). Absent on every other row.
   */
  turn?: PeyoteTurn;
}

/**
 * The two odd-count peyote turns this app writes out: the classic figure-8
 * once, at the first turn (the end of row 3, where the edge has only the
 * tail and no thread loop to catch), then the modified turn - under the
 * thread loop the turns before left at that edge - at every turn after.
 */
export type PeyoteTurn = 'figure-8' | 'modified';

/**
 * How to work each turn, for the note beside an odd-count word chart.
 *
 * Sources (checked December 2026):
 * - Fire Mountain Gems, "How to Create an Even and Odd Count Peyote Stitch"
 *   (H11S): the weave-through turn at the end of row 3, then "pass the
 *   needle through the loop of thread at the end of the previous row" at
 *   the end of every other row after.
 * - Interweave, "Making That Crazy Flat Odd-Count Peyote Stitch Turn": the
 *   "classic Figure Eight", and the easiest method, "Stitch under the thread
 *   between the last two edge beads, then back into the bead you just added".
 */
export const ODD_COUNT_TURNS: Readonly<Record<PeyoteTurn, string>> = {
  'figure-8':
    'Figure-8 turn (first turn only, normally the end of row 3): pick up the last bead at the ' +
    'right edge, then lock it with a figure-8 through the first beads you strung: go through the ' +
    'edge bead beside it and the next two beads, turn back through the bead beside the one you ' +
    'came out of, go diagonally through the next two beads, and come back out of the bead you ' +
    'just added, now heading left for the next row.',
  modified:
    'Modified turn (every turn after, at the end of rows 5, 7, 9...): pick up the last bead at ' +
    'the right edge, slide the needle under the thread loop between the two edge beads below, ' +
    'then go back up through the bead you just added and carry on with the next row. Keep the ' +
    'tension even so the edge stays flat.',
};

/**
 * Flat peyote is odd-count when the chart has an odd number of columns
 * (3 or more): rows then alternate between one bead more and one bead
 * fewer, and every other row needs a turn at the right edge.
 */
export function isOddCountPeyote(width: number): boolean {
  return width >= 3 && width % 2 === 1;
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
 * Peyote (`columns`, odd columns half a bead lower), flat, worked from the top of the chart: each worked row is every other bead
 * across. Rows 1 and 2 are picked up together as one string - the top bead
 * of every column, RIGHT to left, so the last bead strung is column 0's.
 * Row 3 starts at that edge: pick up a bead, skip the last bead strung and
 * go through the next. The skipped beads (the last strung, then every other
 * one back) are the raised beads, and each row-3 bead stacks on one of them,
 * so they must be the high (even) columns: stringing left to right would
 * mirror the stagger and shift row 3 by a column. Row 3 then runs left to
 * right into the even columns' second bead; row 4 right to left into the odd
 * columns; and so on, turning at each edge (1-drop: one bead per stitch).
 *
 * Odd-count (an odd number of columns, `isOddCountPeyote`): the first and
 * last columns are both even, so both are high. The last bead strung is
 * still column 0's (high), so row 3 starts there as above. The left-to-right
 * rows (3, 5, 7...) then hold one bead more than the right-to-left ones:
 * their last bead goes into column W-1, at the right edge, with no up bead
 * beyond it to stitch into. Those rows end with a turn that locks the bead -
 * the figure-8 the first time, the modified turn after (`ODD_COUNT_TURNS`).
 * The right-to-left rows end by going through column 0's bead and turn at
 * the left edge as in even-count peyote. A left-to-right row whose last
 * bead is a gap ends one stitch early, through column W-2, and turns there
 * as in even-count peyote: no locking turn.
 * *
 * Brick (`rows`, odd rows half a bead to the right): row 1 is the ladder
 * row, left to right; each following row is worked back the other way.
 */
export function wordChart(
  grid: readonly ArrayLike<number>[],
  width: number,
  height: number,
  offset: WordChartLayout,
): WordChartRow[] {
  const rows: WordChartRow[] = [];
  if (width <= 0 || height <= 0) return rows;
  const line = (
    label: string,
    numbers: number[],
    direction: 'ltr' | 'rtl',
    cells: number[],
    strung = false,
    turn?: PeyoteTurn,
  ) => {
    const ordered = direction === 'ltr' ? cells : [...cells].reverse();
    const runs = toRuns(ordered);
    const beads = ordered.filter((v) => v !== EMPTY_CELL).length;
    rows.push({ label, rows: numbers, direction, runs, beads, strung, ...(turn ? { turn } : {}) });
  };

  if (offset === 'loom') {
    // Loom (#59): every row is one pass of the weft. Pick up the whole row
    // left to right, press it up between the warps, then go back through
    // the beads above the warps.
    for (let y = 0; y < height; y++) line(`Row ${y + 1}`, [y + 1], 'ltr', Array.from(grid[y]));
    return rows;
  }

  if (offset === 'rows') {
    for (let y = 0; y < height; y++) {
      line(`Row ${y + 1}`, [y + 1], y % 2 === 0 ? 'ltr' : 'rtl', Array.from(grid[y]));
    }
    return rows;
  }

  // Peyote. Grid row 0, read right to left, is rows 1 and 2 strung together:
  // even columns' top beads (the high ones, skipped when row 3 starts) are
  // row 1, odd columns' (half a bead lower) row 2.
  line(width > 1 ? 'Row 1&2' : 'Row 1', width > 1 ? [1, 2] : [1], 'rtl', Array.from(grid[0]), true);
  const oddCount = isOddCountPeyote(width);
  let turned = false;
  for (let y = 1; y < height; y++) {
    const evens: number[] = [];
    const odds: number[] = [];
    for (let x = 0; x < width; x++) (x % 2 === 0 ? evens : odds).push(grid[y][x]);
    const evenRow = 2 * y + 1;
    // Odd-count: this left-to-right row ends on column W-1, the right edge.
    let turn: PeyoteTurn | undefined;
    if (oddCount && isBead(grid[y][width - 1])) {
      turn = turned ? 'modified' : 'figure-8';
      turned = true;
    }
    line(`Row ${evenRow}`, [evenRow], 'ltr', evens, false, turn);
    if (odds.length > 0) line(`Row ${evenRow + 1}`, [evenRow + 1], 'rtl', odds);
  }
  return rows;
}

function isBead(value: number): boolean {
  return value >= 0;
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
 * One word-chart line, e.g. "Row 1&2 (R→L): 1 C, 2 B, 3 A". `ascii` spells the
 * direction "L-R"/"R-L" for fonts without arrows (the PDF's standard fonts).
 */
export function formatWordChartRow(row: WordChartRow, options: { ascii?: boolean } = {}): string {
  const arrow = options.ascii ? '-' : '→';
  const direction = row.direction === 'ltr' ? `L${arrow}R` : `R${arrow}L`;
  const runs = row.runs
    .map((run) => `${run.count} ${run.paletteIndex < 0 ? 'skip' : beadLetter(run.paletteIndex)}`)
    .join(', ');
  const turn = row.turn ? `, then ${row.turn} turn` : '';
  return `${row.label} (${direction}): ${runs}${turn}`;
}

/**
 * The introduction to a peyote word chart, even- or odd-count by the
 * chart's width. `ascii` writes "L-R" for fonts without arrows.
 */
export function peyoteIntro(width: number, options: { ascii?: boolean } = {}): string {
  const lr = options.ascii ? 'L-R' : 'L→R';
  const rl = options.ascii ? 'R-L' : 'R→L';
  const odd = isOddCountPeyote(width);
  const start =
    `Flat ${odd ? `odd-count peyote (${width} beads across)` : 'even-count peyote'}, worked from ` +
    'the top of the chart. Pick up the beads for rows 1 and 2 together as one string, right to ' +
    "left, so the last bead strung is the chart's top-left bead. Start row 3 at that edge: pick up " +
    'a bead, skip the last bead strung and go through the next. Then add one bead per stitch ' +
    '(1-drop)';
  if (!odd) return `${start}, turning at each edge.`;
  const more = (width + 1) / 2;
  return (
    `${start}. Rows worked ${lr} (3, 5, 7...) have ${more} beads and end at the right edge with ` +
    'nothing to stitch into, so they end with a turn: a figure-8 turn the first time (after ' +
    `row 3), a modified turn after that. Rows worked ${rl} have ${more - 1} beads and turn at ` +
    'the left edge as usual.'
  );
}
