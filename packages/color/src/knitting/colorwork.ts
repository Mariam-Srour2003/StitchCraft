import type { KnitMethod } from '@hobbygrid/types';
import { EMPTY_CELL } from '@hobbygrid/types';

/**
 * Knitting colourwork helpers: chart checks and written row-by-row
 * instructions. All pure, so they can run on every edit and on the server.
 *
 * Grids are top-to-bottom like everywhere else in the app (`rows[0]` is the
 * top of the chart), but knitting starts at the bottom: knitted row 1 is the
 * chart's last grid row. Every result reports both the knitted row number
 * (`row`, 1 = bottom) and the grid row (`y`).
 */

type GridRow = Int16Array | readonly number[];

/** A colour carried behind the work for too long. */
export interface FloatIssue {
  /** Knitted row number, 1 = bottom of the chart. */
  row: number;
  /** Grid row (0 = top). */
  y: number;
  /** Palette index of the colour being carried. */
  color: number;
  /** First grid column of the float (0 = left). */
  startX: number;
  /** Stitches the float passes behind. */
  length: number;
}

/**
 * Where a colour is carried more than `maxFloat` stitches behind the work.
 * In stranded knitting a colour not in use runs along the back ("floats")
 * until its next stitch in the same row, so every gap between two stitches
 * of one colour is a float of that colour. Before a colour's first stitch
 * and after its last there is no float: it hasn't been joined yet, or is
 * dropped. Empty cells count as stitches in another colour.
 */
export function floatCheck(rows: readonly GridRow[], maxFloat: number): FloatIssue[] {
  const issues: FloatIssue[] = [];
  const height = rows.length;
  for (let y = height - 1; y >= 0; y--) {
    const row = rows[y];
    // Last column each colour was worked in this row.
    const lastSeen = new Map<number, number>();
    for (let x = 0; x < row.length; x++) {
      const color = row[x];
      if (color === EMPTY_CELL) continue;
      const previous = lastSeen.get(color);
      if (previous !== undefined) {
        const length = x - previous - 1;
        if (length > maxFloat) {
          issues.push({ row: height - y, y, color, startX: previous + 1, length });
        }
      }
      lastSeen.set(color, x);
    }
  }
  return issues.sort((a, b) => a.row - b.row || a.startX - b.startX || a.color - b.color);
}

/** A row worked in more colours than stranded knitting comfortably carries. */
export interface ColorsPerRowIssue {
  /** Knitted row number, 1 = bottom of the chart. */
  row: number;
  /** Grid row (0 = top). */
  y: number;
  /** Palette indexes used in the row, in the order they first appear from the right. */
  colors: number[];
}

/**
 * Rows using more than `maxColors` colours (empty cells don't count).
 * Stranded (Fair Isle) knitting carries two colours per row; more makes the
 * fabric thick and the tension hard to keep even.
 */
export function colorsPerRow(rows: readonly GridRow[], maxColors = 2): ColorsPerRowIssue[] {
  const issues: ColorsPerRowIssue[] = [];
  const height = rows.length;
  for (let y = height - 1; y >= 0; y--) {
    const row = rows[y];
    const colors: number[] = [];
    for (let x = row.length - 1; x >= 0; x--) {
      const color = row[x];
      if (color !== EMPTY_CELL && !colors.includes(color)) colors.push(color);
    }
    if (colors.length > maxColors) issues.push({ row: height - y, y, colors });
  }
  return issues;
}

/** Letter naming a palette colour in written instructions: A, B, ... Z, AA, AB, ... */
export function colorLetter(index: number): string {
  let n = index;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}

/** A stretch of stitches in one colour, in the order they are knitted. */
export interface StitchRun {
  /** Palette index, or null for empty cells. */
  color: number | null;
  count: number;
}

export interface RowInstruction {
  /** Knitted row (or round) number, 1 = bottom of the chart. */
  row: number;
  /** Grid row (0 = top). */
  y: number;
  /** Right side or wrong side for flat knitting; null in the round, where every round is RS. */
  side: 'RS' | 'WS' | null;
  /** Which way the chart row is read. */
  direction: 'right-to-left' | 'left-to-right';
  runs: StitchRun[];
  /** E.g. "Row 3 (RS): 4 A, 2 B, 6 A", "Round 3: 4 A, 2 B" or, crocheted, "Row 3 (RS): 4 sc in A, 2 sc in B". */
  text: string;
}

/**
 * Written instructions, one line per row, in knitting order: row 1 is the
 * bottom of the chart. Flat knitting turns at each end, so right-side
 * (odd) rows are read right to left and wrong-side (even) rows left to
 * right; in the round every round is a right-side round read right to left.
 * Consecutive stitches in one colour are grouped ("4 A"). Tapestry crochet
 * reads the chart the same way (right-handed: odd rows right to left, even
 * rows left to right; rounds all right to left) and names its stitch:
 * pass `stitch: 'sc'` for "4 sc in A".
 */
export function rowInstructions(
  rows: readonly GridRow[],
  method: KnitMethod = 'flat',
  label: (color: number) => string = colorLetter,
  stitch: string | null = null,
): RowInstruction[] {
  const height = rows.length;
  const out: RowInstruction[] = [];
  for (let n = 1; n <= height; n++) {
    const y = height - n;
    const row = rows[y];
    const side = method === 'round' ? null : n % 2 === 1 ? 'RS' : 'WS';
    const direction = side === 'WS' ? 'left-to-right' : 'right-to-left';
    const runs: StitchRun[] = [];
    for (let i = 0; i < row.length; i++) {
      const x = direction === 'right-to-left' ? row.length - 1 - i : i;
      const color = row[x] === EMPTY_CELL ? null : row[x];
      const last = runs[runs.length - 1];
      if (last && last.color === color) last.count++;
      else runs.push({ color, count: 1 });
    }
    const steps = runs.map((r) =>
      r.color === null
        ? `${r.count} no stitch`
        : stitch
          ? `${r.count} ${stitch} in ${label(r.color)}`
          : `${r.count} ${label(r.color)}`,
    );
    const name = method === 'round' ? `Round ${n}` : `Row ${n} (${side})`;
    out.push({ row: n, y, side, direction, runs, text: `${name}: ${steps.join(', ')}` });
  }
  return out;
}

/** One stitch's width / one row's height for a gauge: rows per 10 cm over stitches per 10 cm. */
export function gaugeAspect(stitchesPer10cm: number, rowsPer10cm: number): number {
  return rowsPer10cm / stitchesPer10cm;
}
