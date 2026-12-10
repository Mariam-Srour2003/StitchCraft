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
  /**
   * Odd-count peyote: the row's last bead sits at the left edge with no bead
   * to stitch into, so the row ends with a turn that locks it (see
   * `ODD_COUNT_TURNS`). Absent on every other row.
   */
  turn?: PeyoteTurn;
}

/**
 * The two odd-count peyote turns this app writes out: the classic figure-8
 * once, at the end of row 3 (the edge has only the tail there, no thread
 * loop to catch), then the modified turn - under the thread loop the turn
 * before left at that edge - at the end of rows 5, 7, 9...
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
    'Figure-8 turn (end of row 3 only): pick up the last bead, then lock it with a figure-8 ' +
    'through the first beads you strung: go through the edge bead beside it and the next two ' +
    'beads, turn back through the bead beside the one you came out of, go diagonally through ' +
    'the next two beads, and come back out of the bead you just added, now heading the other ' +
    'way for row 4.',
  modified:
    'Modified turn (end of rows 5, 7, 9...): pick up the last bead, slide the needle under the ' +
    'thread loop between the two edge beads below, then go back up through the bead you just ' +
    'added and carry on with the next row. Keep the tension even so the edge stays flat.',
};

/**
 * Flat peyote is odd-count when the chart has an odd number of columns
 * (3 or more): rows then alternate between one bead more and one bead
 * fewer, and every other row needs a turn at the left edge.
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
 * Peyote (`columns`, odd columns half a bead lower), flat, worked from the
 * top of the chart: each worked row is every other bead across. Rows 1 and
 * 2 are picked up together as one string - the top bead of every column,
 * left to right (1-drop: one bead per stitch from then on). Row 3 then adds
 * a bead between each pair, right to left, into the even columns' second
 * bead; row 4 left to right into the odd columns; and so on, turning at
 * each edge.
 *
 * Odd-count (an odd number of columns): the first and last columns are
 * both even, so the right-to-left rows hold one bead more than the
 * left-to-right ones and end at the left edge with no bead to stitch into.
 * Those rows (3, 5, 7...) end with a turn: the figure-8 after row 3, the
 * modified turn after the rest (`ODD_COUNT_TURNS`). The right edge turns
 * as in even-count peyote. A row whose edge bead is a gap ends one stitch
 * early, inside the piece, and needs no turn.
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
    turn?: PeyoteTurn,
  ) => {
    const ordered = direction === 'ltr' ? cells : [...cells].reverse();
    const runs = toRuns(ordered);
    const beads = ordered.filter((v) => v !== EMPTY_CELL).length;
    rows.push({ label, rows: numbers, direction, runs, beads, strung, ...(turn ? { turn } : {}) });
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
  const oddCount = isOddCountPeyote(width);
  for (let y = 1; y < height; y++) {
    const evens: number[] = [];
    const odds: number[] = [];
    for (let x = 0; x < width; x++) (x % 2 === 0 ? evens : odds).push(grid[y][x]);
    const evenRow = 2 * y + 1;
    // Odd-count: this right-to-left row ends on column 0, at the edge.
    const turn: PeyoteTurn | undefined =
      oddCount && isBead(grid[y][0]) ? (evenRow === 3 ? 'figure-8' : 'modified') : undefined;
    line(`Row ${evenRow}`, [evenRow], 'rtl', evens, false, turn);
    if (odds.length > 0) line(`Row ${evenRow + 1}`, [evenRow + 1], 'ltr', odds);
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
 * One word-chart line, e.g. "Row 1&2 (L→R): 3 A, 2 B". `ascii` spells the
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
  if (!isOddCountPeyote(width)) {
    return (
      'Flat even-count peyote, worked from the top of the chart. Pick up the beads for rows 1 and 2 ' +
      'together as one string, then add one bead per stitch (1-drop), turning at each edge.'
    );
  }
  const more = (width + 1) / 2;
  return (
    `Flat odd-count peyote (${width} beads across), worked from the top of the chart. Pick up the ` +
    'beads for rows 1 and 2 together as one string, then add one bead per stitch (1-drop). ' +
    `Rows worked ${rl} have ${more} beads and end at the left edge with nothing to stitch into, so ` +
    `they end with a turn: a figure-8 turn after row 3, a modified turn after rows 5, 7, 9... ` +
    `Rows worked ${lr} have ${more - 1} beads and turn at the right edge as usual.`
  );
}
