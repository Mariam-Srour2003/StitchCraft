import {
  craftProfile,
  cutSquareIn,
  cuttingInstruction,
  formatInches,
  formatYards,
  mosaicSettings,
  piecingOrder,
  piecingRowText,
  quiltCutting,
  quiltSquareFor,
  sheetMap,
  type SheetSection,
  stripPiecingSavings,
  tilesPerSheetSide,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';

/**
 * The extra guides a pattern page shows for some crafts (see
 * `CraftProfile.chartPages`), built from the shared craft maths in
 * `@hobbygrid/color` so the page and the PDF say the same thing.
 */

/** Rows of the decoded grid; -1 is an empty cell. */
type Grid = readonly ArrayLike<number>[];

export interface SheetGuide {
  sheetSide: number;
  across: number;
  down: number;
  sections: (SheetSection & { tiles: number })[];
}

/** Mosaics: the design split into sheet-sized sections A1, A2 ..., with tiles in each. */
export function sheetGuide(pattern: Pattern, grid: Grid): SheetGuide | null {
  if (!craftProfile(pattern.type).chartPages?.includes('sheet-map')) return null;
  const side = tilesPerSheetSide(mosaicSettings(pattern.meta).tileSizeMm);
  const map = sheetMap(pattern.width, pattern.height, side);
  return {
    sheetSide: map.sheetSide,
    across: map.across,
    down: map.down,
    sections: map.sections.map((section) => {
      let tiles = 0;
      for (let y = section.rows.from - 1; y < section.rows.to; y++) {
        for (let x = section.columns.from - 1; x < section.columns.to; x++) {
          if ((grid[y]?.[x] ?? -1) >= 0) tiles++;
        }
      }
      return { ...section, tiles };
    }),
  };
}

export interface QuiltGuide {
  finished: string;
  cut: string;
  /** One line per colour used, most squares first. */
  cutting: { symbol: string; hex: string; text: string; yards: string }[];
  totalYards: string;
  /** "Row 1: A ×2, B, A ×3", top to bottom. */
  piecing: string[];
  /** Strip-piecing hint, or null when no row has two same-colour squares side by side. */
  stripHint: string | null;
}

/** Pixel quilts: cutting list, yardage and the row-by-row piecing order. */
export function quiltGuide(
  pattern: Pattern,
  grid: Grid,
  counts: readonly number[],
): QuiltGuide | null {
  const pages = craftProfile(pattern.type).chartPages ?? [];
  if (!pages.includes('cutting-list') && !pages.includes('piecing-order')) return null;
  const finished = quiltSquareFor(pattern.meta);
  const symbol = (i: number) => pattern.palette[i]?.symbol ?? `#${i + 1}`;

  let total = 0;
  const cutting = pattern.palette
    .map((entry, i) => ({ entry, i, count: counts[i] ?? 0 }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ entry, i, count }) => {
      const plan = quiltCutting(count, finished);
      total += plan.yards;
      return {
        symbol: entry.symbol,
        hex: entry.color.hex,
        text: cuttingInstruction(symbol(i), plan),
        yards: formatYards(plan.yards),
      };
    });

  const rows = piecingOrder(grid, pattern.width, pattern.height);
  const { runs, seamsSaved } = stripPiecingSavings(rows, finished);
  return {
    finished: formatInches(finished),
    cut: formatInches(cutSquareIn(finished)),
    cutting,
    totalYards: formatYards(total),
    piecing: rows.map((runs, y) => piecingRowText(y + 1, runs, symbol)),
    stripHint:
      runs > 0
        ? `Strip piecing: ${runs} ${runs === 1 ? 'run' : 'runs'} of same-colour squares can each be cut as one ${formatInches(cutSquareIn(finished))}"-tall rectangle (squares × ${formatInches(finished)}" + ½" long, up to the 42" width of fabric), saving ${seamsSaved} ${seamsSaved === 1 ? 'seam' : 'seams'}.`
        : null,
  };
}
