/**
 * Pixel quilts: every cell is one square of fabric, sewn into rows and the
 * rows sewn together. Sizes, cutting from width-of-fabric strips, yardage
 * and the row-by-row piecing order.
 *
 * Sources (checked December 2026):
 * - Seam allowance: "I will need to have a 1/4 inch on each side of the
 *   square ... The rule is to add 1/2 inch to the finished length and width
 *   of squares and rectangles" (Leila Gardunia, Quilt Math and Drafting,
 *   part 1: squares).
 * - Width of fabric: "Most quilt patterns assume you have a 42" usable width
 *   of fabric"; quilting cotton is usually 42-44" selvedge to selvedge
 *   (Lo & Behold Stitchery, How to cut WOF strips).
 * - Quilt shops cut yardage in 1/8 yard steps, so amounts are rounded up to
 *   the next 1/8 yd.
 */

/** Finished square sides people choose between, in inches. */
export const QUILT_SQUARE_SIZES_IN: readonly number[] = [1, 1.5, 2, 2.5];
export const DEFAULT_QUILT_SQUARE_IN = 2;
/** Seam allowance on each side of a square, in inches. */
export const SEAM_ALLOWANCE_IN = 0.25;
/** Usable width of fabric (selvedge to selvedge, selvedges trimmed), in inches. */
export const USABLE_WOF_IN = 42;
export const INCHES_PER_YARD = 36;
/** Yardage is bought in eighths of a yard. */
export const YARDAGE_STEP_YD = 1 / 8;

/** A quilt pattern's finished square size, defaulting to 2". */
export function quiltSquareFor(meta: { quiltSquareIn?: number }): number {
  return meta.quiltSquareIn && meta.quiltSquareIn > 0
    ? meta.quiltSquareIn
    : DEFAULT_QUILT_SQUARE_IN;
}

/** Cut size of a square: finished size plus 1/4" seam allowance on each side. */
export function cutSquareIn(finishedIn: number): number {
  return finishedIn + 2 * SEAM_ALLOWANCE_IN;
}

/** Finished quilt top in inches: cells x finished square (seams sewn). */
export function quiltFinishedSizeIn(
  width: number,
  height: number,
  finishedIn: number,
): { width: number; height: number } {
  return { width: width * finishedIn, height: height * finishedIn };
}

/** Squares one width-of-fabric strip yields. */
export function squaresPerStrip(finishedIn: number): number {
  return Math.max(1, Math.floor(USABLE_WOF_IN / cutSquareIn(finishedIn) + 1e-9));
}

/** Rounds yards up to the next 1/8 yard. */
export function roundUpToEighthYard(yards: number): number {
  if (yards <= 0) return 0;
  return Math.ceil(yards / YARDAGE_STEP_YD - 1e-9) * YARDAGE_STEP_YD;
}

/** What to cut, and buy, for one colour. */
export interface QuiltCutting {
  squares: number;
  /** Width of each strip, cut selvedge to selvedge (= the square's cut size). */
  stripWidthIn: number;
  strips: number;
  squaresPerStrip: number;
  /** Fabric to buy, rounded up to 1/8 yd. */
  yards: number;
}

export function quiltCutting(squares: number, finishedIn: number): QuiltCutting {
  const stripWidthIn = cutSquareIn(finishedIn);
  const perStrip = squaresPerStrip(finishedIn);
  const strips = squares > 0 ? Math.ceil(squares / perStrip) : 0;
  return {
    squares: Math.max(0, squares),
    stripWidthIn,
    strips,
    squaresPerStrip: perStrip,
    yards: roundUpToEighthYard((strips * stripWidthIn) / INCHES_PER_YARD),
  };
}

/** Fabric to buy for a number of squares, in yards (multiples of 1/8). */
export function quiltYardsNeeded(squares: number, finishedIn: number): number {
  return quiltCutting(squares, finishedIn).yards;
}

const FRACTIONS: Readonly<Record<number, string>> = {
  0.25: '¼',
  0.5: '½',
  0.75: '¾',
};

/** Inches as quilters write them: 2.5 -> 2½, 0.25 -> ¼, 3 -> 3. */
export function formatInches(inches: number): string {
  const whole = Math.floor(inches + 1e-9);
  const rest = Math.round((inches - whole) * 100) / 100;
  if (rest === 0) return String(whole);
  const fraction = FRACTIONS[rest];
  if (!fraction) return String(Math.round(inches * 100) / 100);
  return whole === 0 ? fraction : `${whole}${fraction}`;
}

const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

/**
 * Yards in eighths, as quilt shops write them: 0.375 -> "⅜ yd",
 * 1.25 -> "1¼ yd" (the same vulgar fractions as `formatInches`).
 *
 * `ascii` spells the fraction out instead (0.375 -> "3/8 yd", 1.25 ->
 * "1 1/4 yd") for output whose font has no ⅛/⅜/⅝/⅞ glyphs: the PDF uses
 * pdfkit's standard fonts, whose WinAnsi encoding has only ¼, ½ and ¾.
 */
export function formatYards(yards: number, options: { ascii?: boolean } = {}): string {
  const eighths = Math.round(yards * 8);
  if (eighths <= 0) return '0 yd';
  const whole = Math.floor(eighths / 8);
  const rest = eighths % 8;
  if (!options.ascii) return `${whole > 0 ? whole : ''}${EIGHTHS[rest]} yd`;
  let num = rest;
  let den = 8;
  while (num > 0 && num % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  const fraction = num > 0 ? `${num}/${den}` : '';
  return `${[whole > 0 ? String(whole) : '', fraction].filter(Boolean).join(' ')} yd`;
}

/** "cut 3 strips 2½" × WOF, subcut 46 squares". */
export function cuttingText(cutting: QuiltCutting): string {
  const strips = `${cutting.strips} ${cutting.strips === 1 ? 'strip' : 'strips'}`;
  const squares = `${cutting.squares} ${cutting.squares === 1 ? 'square' : 'squares'}`;
  return `cut ${strips} ${formatInches(cutting.stripWidthIn)}" × WOF, subcut ${squares}`;
}

/** "Colour A: cut 3 strips 2½" × WOF, subcut 46 squares". */
export function cuttingInstruction(label: string, cutting: QuiltCutting): string {
  return `${label}: ${cuttingText(cutting)}`;
}

/** A run of squares of one colour, left to right in a row; -1 is an empty cell. */
export interface PiecingRun {
  paletteIndex: number;
  length: number;
}

/**
 * Piecing order: for each row, its colours left to right, with neighbouring
 * squares of the same colour merged into one run. Sew each row's squares
 * together in this order, then sew the rows together top to bottom.
 */
export function piecingOrder(
  grid: readonly ArrayLike<number>[],
  width: number,
  height = grid.length,
): PiecingRun[][] {
  const rows: PiecingRun[][] = [];
  for (let y = 0; y < height; y++) {
    const runs: PiecingRun[] = [];
    const row = grid[y];
    for (let x = 0; x < width; x++) {
      const value = row?.[x] ?? -1;
      const index = value < 0 ? -1 : value;
      const last = runs[runs.length - 1];
      if (last && last.paletteIndex === index) last.length++;
      else runs.push({ paletteIndex: index, length: 1 });
    }
    rows.push(runs);
  }
  return rows;
}

/** "Row 1: A ×3, B, A ×2" - one line of the piecing order. */
export function piecingRowText(
  rowNumber: number,
  runs: readonly PiecingRun[],
  label: (paletteIndex: number) => string,
): string {
  const parts = runs.map((run) => {
    const name = run.paletteIndex < 0 ? '(empty)' : label(run.paletteIndex);
    return run.length > 1 ? `${name} ×${run.length}` : name;
  });
  return `Row ${rowNumber}: ${parts.join(', ')}`;
}

/** Most squares one rectangle can replace: it has to fit across the usable width of fabric. */
export function maxSquaresPerRectangle(finishedIn: number): number {
  return Math.max(1, Math.floor((USABLE_WOF_IN - 2 * SEAM_ALLOWANCE_IN) / finishedIn + 1e-9));
}

/**
 * Strip-piecing hint: a run of n same-colour squares can be cut as one
 * rectangle (n x finished + ½") × cut size instead of n squares, saving
 * n - 1 seams. A rectangle has to fit across the 42" width of fabric, so a
 * longer run is split into as few rectangles as fit. Counts the rectangles
 * (of two or more squares) and the seams they save.
 */
export function stripPiecingSavings(
  rows: readonly (readonly PiecingRun[])[],
  finishedIn: number,
): { runs: number; seamsSaved: number } {
  const most = maxSquaresPerRectangle(finishedIn);
  let runs = 0;
  let seamsSaved = 0;
  for (const row of rows) {
    for (const run of row) {
      if (run.paletteIndex < 0 || run.length < 2) continue;
      const rectangles = Math.ceil(run.length / most);
      // A leftover single square stays a square.
      const leftoverSingle = run.length % most === 1 && rectangles > 1 ? 1 : 0;
      runs += rectangles - leftoverSingle;
      seamsSaved += run.length - rectangles;
    }
  }
  return { runs, seamsSaved };
}

/** Cut length of a rectangle replacing `length` squares in a row, in inches. */
export function runRectangleLengthIn(length: number, finishedIn: number): number {
  return length * finishedIn + 2 * SEAM_ALLOWANCE_IN;
}
