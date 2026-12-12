import type {
  BeadCatalogue,
  Bead3dSpec,
  DmcColor,
  EncodedRow,
  PaletteEntry,
} from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { beadColorsForConversion } from '../beads';
import { nearestDmc } from '../match/nearest-dmc';
import { hexToRgb } from '../space/srgb-lab';
import type { FlatPiece } from './templates';

/** The bead in `catalogue` closest to the colour a template suggests for a piece. */
export function suggestedBeadColor(
  piece: Pick<FlatPiece, 'suggestedHex'>,
  catalogue: BeadCatalogue,
): DmcColor {
  return nearestDmc(hexToRgb(piece.suggestedHex), beadColorsForConversion(catalogue)).color;
}

/**
 * A piece's starting chart: every bead of its outline in one colour, and the
 * doorway, slots and gable steps left empty so they show in the editor.
 */
export function piecePatternContent(
  piece: Pick<FlatPiece, 'mask'>,
  color: DmcColor,
): { palette: PaletteEntry[]; grid: EncodedRow[] } {
  return {
    palette: [{ index: 0, color, symbol: 'A' }],
    grid: encodeGrid(piece.mask.map((row) => row.map((cell) => (cell ? 0 : null)))),
  };
}

/**
 * The template a project was made from, read from its piece patterns'
 * meta (every piece carries it). Null for an ordinary project.
 */
export function bead3dSpecOf(patterns: ReadonlyArray<{ meta: unknown }>): Bead3dSpec | null {
  for (const pattern of patterns) {
    const piece = (pattern.meta as { piece3d?: { spec?: Bead3dSpec } } | null)?.piece3d;
    if (piece?.spec) return piece.spec;
  }
  return null;
}
