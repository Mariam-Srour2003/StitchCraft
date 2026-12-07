import { craftProfile, tilePitchMm } from '@hobbygrid/color';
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
 * come out slightly smaller. Mosaics add the grout gap to every tile
 * (cells x (tile + grout)); pixel quilts multiply by the finished square in
 * inches (the cut squares are ½" bigger, but that goes into the seams).
 */
export function computeFinishedSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  fabricCountOrDrillSizeMm: number,
  groutMm = 0,
): FinishedSize | null {
  if (fabricCountOrDrillSizeMm <= 0) return null;

  const sizing = craftProfile(type).sizing;
  const pitchMm =
    sizing === 'tile-size'
      ? tilePitchMm(fabricCountOrDrillSizeMm, groutMm)
      : fabricCountOrDrillSizeMm;
  const inches =
    sizing === 'fabric-count'
      ? {
          width: gridWidth / fabricCountOrDrillSizeMm,
          height: gridHeight / fabricCountOrDrillSizeMm,
        }
      : sizing === 'quilt-square'
        ? {
            width: gridWidth * fabricCountOrDrillSizeMm,
            height: gridHeight * fabricCountOrDrillSizeMm,
          }
        : {
            width: (gridWidth * pitchMm) / MM_PER_INCH,
            height: (gridHeight * pitchMm) / MM_PER_INCH,
          };

  return {
    inches,
    cm: { width: inches.width * 2.54, height: inches.height * 2.54 },
  };
}
