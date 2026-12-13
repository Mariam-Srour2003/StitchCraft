import { EMPTY_CELL } from '@hobbygrid/types';

import { colorLetter } from '../knitting/colorwork';

type GridRow = Int16Array | readonly number[];

/** One row of an alpha friendship bracelet, in knotting order. */
export interface AlphaRow {
  /** 1-based, from the top of the chart: alphas are knotted from the top down. */
  row: number;
  /** Odd rows run left to right in forward knots, even rows back in backward knots. */
  direction: 'left-to-right' | 'right-to-left';
  knot: 'forward' | 'backward';
  runs: { color: number | null; count: number }[];
  text: string;
}

/**
 * An alpha bracelet chart written out row by row (#59). Every square is one
 * knot, made with the leading string of its colour around one base string.
 * Row 1 is the top of the chart, knotted left to right in forward knots (f);
 * row 2 comes back right to left in backward knots (b), and so on. A change
 * of colour picks up that colour's leading string; the one put down is
 * carried behind until it is needed again (BraceletBook, alpha pattern
 * tutorials, checked December 2026).
 */
export function alphaInstructions(
  rows: readonly GridRow[],
  label: (color: number) => string = colorLetter,
): AlphaRow[] {
  const out: AlphaRow[] = [];
  rows.forEach((cells, y) => {
    const n = y + 1;
    const forward = n % 2 === 1;
    const runs: AlphaRow['runs'] = [];
    for (let i = 0; i < cells.length; i++) {
      const x = forward ? i : cells.length - 1 - i;
      const color = cells[x] === EMPTY_CELL || cells[x] < 0 ? null : cells[x];
      const last = runs[runs.length - 1];
      if (last && last.color === color) last.count++;
      else runs.push({ color, count: 1 });
    }
    const k = forward ? 'f' : 'b';
    const steps = runs.map((r) =>
      r.color === null ? `${r.count} skip` : `${r.count} ${k} in ${label(r.color)}`,
    );
    out.push({
      row: n,
      direction: forward ? 'left-to-right' : 'right-to-left',
      knot: forward ? 'forward' : 'backward',
      runs,
      text: `Row ${n} (${forward ? 'L→R' : 'R→L'}): ${steps.join(', ')}`,
    });
  });
  return out;
}

/** Extra base string each end for tying on and tying off, in cm. */
export const ALPHA_TIE_CM = 15;

/**
 * What to cut for an alpha bracelet: one base string per knot across, plus
 * one leading string per colour. Base strings run the bracelet's length plus
 * `ALPHA_TIE_CM` at each end; `lengthCm` is the knotted length from the gauge.
 */
export function alphaStrings(
  width: number,
  colors: number,
  lengthCm: number,
): { baseStrings: number; leadingStrings: number; baseLengthCm: number } {
  return {
    baseStrings: Math.max(0, width),
    leadingStrings: Math.max(0, colors),
    baseLengthCm: Math.ceil(Math.max(0, lengthCm) + 2 * ALPHA_TIE_CM),
  };
}
