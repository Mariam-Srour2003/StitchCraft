import { craftProfile } from '@hobbygrid/color';
import type { PatternType } from '@hobbygrid/types';

export interface FinishedSize {
  inches: { width: number; height: number };
  cm: { width: number; height: number };
}

const MM_PER_INCH = 25.4;

/**
 * Finished physical dimensions. Cross-stitch/color-by-number size by fabric
 * (Aida) count - stitches per inch. Diamond painting and fuse beads size by
 * the piece in millimetres (drill size, or bead size = peg spacing), since
 * pieces sit edge to edge rather than being counted against a fabric mesh.
 * Fused beads shrink a little as they melt together, so a fused piece can
 * come out slightly smaller. Knitting sizes by gauge: stitches and rows per
 * 10 cm, measured on the knitter's swatch.
 */
export function computeFinishedSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  fabricCountOrDrillSizeMm: number,
  /** Knitting only: rows per 10 cm (`fabricCountOrDrillSizeMm` is then stitches per 10 cm). */
  rowsPer10cm?: number | null,
): FinishedSize | null {
  if (fabricCountOrDrillSizeMm <= 0) return null;

  if (craftProfile(type).sizing === 'gauge') {
    // Knitting: stitches and rows per 10 cm, which usually differ.
    const rows = rowsPer10cm && rowsPer10cm > 0 ? rowsPer10cm : fabricCountOrDrillSizeMm;
    const cm = {
      width: (gridWidth * 10) / fabricCountOrDrillSizeMm,
      height: (gridHeight * 10) / rows,
    };
    return { cm, inches: { width: cm.width / 2.54, height: cm.height / 2.54 } };
  }

  const inches =
    craftProfile(type).sizing !== 'fabric-count'
      ? {
          width: (gridWidth * fabricCountOrDrillSizeMm) / MM_PER_INCH,
          height: (gridHeight * fabricCountOrDrillSizeMm) / MM_PER_INCH,
        }
      : {
          width: gridWidth / fabricCountOrDrillSizeMm,
          height: gridHeight / fabricCountOrDrillSizeMm,
        };

  return {
    inches,
    cm: { width: inches.width * 2.54, height: inches.height * 2.54 },
  };
}
