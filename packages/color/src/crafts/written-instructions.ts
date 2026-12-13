import type { KnitMethod, PatternType } from '@hobbygrid/types';

import { c2cInstructions, filetInstructions } from '../crochet/crochet';
import { colorLetter, rowInstructions } from '../knitting/colorwork';
import { alphaInstructions } from './alpha-bracelet';
import { craftProfile } from './craft-profiles';

type GridRow = Int16Array | readonly number[];

/** A chart written out in words, ready for the pattern viewer or the chart PDF. */
export interface WrittenInstructions {
  /** Short heading for the viewer: "Row by row", "Diagonal by diagonal". */
  heading: string;
  /** Longer title for the PDF page: "Row by row (flat)". */
  title: string;
  /** How to read the lines, one sentence or two per note. */
  notes: string[];
  /** Whether the lines name colours by letter, so a colour key belongs with them. */
  colorKey: boolean;
  /** Flat or in the round, as used (crafts that can't be worked in the round are always flat). */
  method: KnitMethod;
  lines: { row: number; text: string; colors: (number | null)[] }[];
}

/**
 * The written instructions for a pattern of this type, laid out the way its
 * craft profile says (rows, C2C diagonals or filet mesh), or null for crafts
 * without written instructions. `method` only matters for crafts that can
 * be worked in the round.
 */
export function writtenInstructions(
  type: PatternType,
  rows: readonly GridRow[],
  method: KnitMethod = 'flat',
  label: (color: number) => string = colorLetter,
): WrittenInstructions | null {
  const spec = craftProfile(type).instructions;
  if (!spec) return null;
  const width = rows[0]?.length ?? 0;
  const used = spec.rounds ? method : 'flat';

  switch (spec.layout) {
    case 'rows': {
      const lines = rowInstructions(rows, used, label, spec.stitch);
      const notes =
        used === 'round'
          ? ['Round 1 is the bottom of the chart. Every round is read right to left.']
          : [
              'Row 1 is the bottom of the chart. Right-side (RS) rows are read right to left, ' +
                'wrong-side (WS) rows left to right.',
            ];
      if (spec.stitch === 'sc') {
        notes.push(
          'Every stitch is a single crochet (sc), worked over the yarn not in use so it is ' +
            'carried inside the stitches. Directions are for right-handed crochet; ' +
            'left-handed, read each row the other way.',
        );
        if (used === 'flat') {
          notes.push(`Start with a chain of ${width + 1} (${width} sc plus 1 turning chain).`);
        }
      }
      return {
        heading: used === 'round' ? 'Round by round' : 'Row by row',
        title: used === 'round' ? 'Round by round (in the round)' : 'Row by row (flat)',
        notes,
        colorKey: true,
        method: used,
        lines: lines.map((l) => ({ row: l.row, text: l.text, colors: l.runs.map((r) => r.color) })),
      };
    }
    case 'diagonals': {
      const lines = c2cInstructions(rows, label);
      const widest = Math.min(width, rows.length);
      return {
        heading: 'Diagonal by diagonal',
        title: 'Corner to corner (C2C), diagonal by diagonal',
        notes: [
          'Row 1 is the single tile in the bottom-right corner. Each square of the chart is one ' +
            'tile (ch 3, 3 dc). Rows increase by a tile at each end until the widest diagonal ' +
            `(${widest} tiles), then decrease.`,
          'Odd rows (↗) read their diagonal from bottom-left to top-right, even rows (↙) from ' +
            'top-right to bottom-left.',
        ],
        colorKey: true,
        method: 'flat',
        lines: lines.map((l) => ({ row: l.row, text: l.text, colors: l.runs.map((r) => r.color) })),
      };
    }
    case 'knots': {
      const lines = alphaInstructions(rows, label);
      return {
        heading: 'Row by row',
        title: 'Alpha bracelet, row by row',
        notes: [
          `Row 1 is the top of the chart. Tie on ${width} base strings and one leading string ` +
            'per colour. Each square is one knot of its colour around one base string.',
          'Odd rows go left to right in forward knots (f); even rows come back right to left ' +
            "in backward knots (b). To change colour, pick up that colour's leading string and " +
            'carry the one you put down behind the base strings.',
        ],
        colorKey: true,
        method: 'flat',
        lines: lines.map((l) => ({ row: l.row, text: l.text, colors: l.runs.map((r) => r.color) })),
      };
    }
    case 'mesh': {
      const lines = filetInstructions(rows);
      return {
        heading: 'Row by row',
        title: 'Filet, row by row',
        notes: [
          'Row 1 is the bottom of the chart. Right-side (RS) rows are read right to left, ' +
            'wrong-side (WS) rows left to right.',
          'Filled: a block worked solid in dc. Open: an open mesh (ch 2 between the dc).',
        ],
        colorKey: false,
        method: 'flat',
        lines: lines.map((l) => ({ row: l.row, text: l.text, colors: [] })),
      };
    }
  }
}
