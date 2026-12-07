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
 * come out slightly smaller.
 */
export function computeFinishedSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  fabricCountOrDrillSizeMm: number,
): FinishedSize | null {
  if (fabricCountOrDrillSizeMm <= 0) return null;

  const sizing = craftProfile(type).sizing;
  // Fabric and canvas are counted in cells per inch; drills and beads by their size in mm.
  const perInch = sizing === 'fabric-count' || sizing === 'canvas-mesh';
  const inches = !perInch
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

/**
 * Canvas to buy for a canvas craft (needlepoint, latch hook): the design
 * plus the craft's bare margin on every side, for blocking and finishing.
 * Null for crafts not worked on canvas.
 */
export function computeCanvasSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  meshCount: number,
): (FinishedSize & { marginInches: number }) | null {
  const canvas = craftProfile(type).canvas;
  const design = computeFinishedSize(type, gridWidth, gridHeight, meshCount);
  if (!canvas || !design) return null;
  const margin = canvas.marginInches;
  const inches = {
    width: design.inches.width + 2 * margin,
    height: design.inches.height + 2 * margin,
  };
  return {
    inches,
    cm: { width: inches.width * 2.54, height: inches.height * 2.54 },
    marginInches: margin,
  };
}
