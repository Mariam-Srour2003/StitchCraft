import { craftProfile, tilePitchMm } from '@hobbygrid/color';
import type { CellLattice, PatternType } from '@hobbygrid/types';
import { latticeExtent, SQUARE_LATTICE } from '@hobbygrid/types';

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
 * 10 cm, measured on the knitter's swatch. Seed beads size by the bead's
 * width as charted (`fabricCountOrDrillSizeMm`), with the lattice adding the
 * bead's height-to-width ratio and the half-bead stagger.
 * Mosaics add the grout gap to every tile
 * (cells x (tile + grout)); pixel quilts multiply by the finished square in
 * inches (the cut squares are ½" bigger, but that goes into the seams).
 */
export function computeFinishedSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  fabricCountOrDrillSizeMm: number,
  /** Knitting only: rows per 10 cm (`fabricCountOrDrillSizeMm` is then stitches per 10 cm). */
  rowsPer10cm?: number | null,
  /** Bead weaving: the staggered lattice and bead shape. */
  lattice: CellLattice = SQUARE_LATTICE,
  /** Mosaics: grout gap in mm, added to every tile. */
  groutMm = 0,
): FinishedSize | null {
  if (fabricCountOrDrillSizeMm <= 0) return null;

  const sizing = craftProfile(type).sizing;
  if (sizing === 'gauge') {
    // Knitting: stitches and rows per 10 cm, which usually differ.
    const rows = rowsPer10cm && rowsPer10cm > 0 ? rowsPer10cm : fabricCountOrDrillSizeMm;
    const cm = {
      width: (gridWidth * 10) / fabricCountOrDrillSizeMm,
      height: (gridHeight * 10) / rows,
    };
    return { cm, inches: { width: cm.width / 2.54, height: cm.height / 2.54 } };
  }

  // Fabric and canvas are counted in cells per inch; quilt squares are inches;
  // drills, beads and tiles by their size in mm (seed beads: the lattice's
  // extent, in bead widths; tiles: plus the grout gap).
  const perInch = sizing === 'fabric-count' || sizing === 'canvas-mesh';
  const extent = latticeExtent(lattice, gridWidth, gridHeight);
  const pitchMm =
    sizing === 'tile-size'
      ? tilePitchMm(fabricCountOrDrillSizeMm, groutMm)
      : fabricCountOrDrillSizeMm;
  const inches = perInch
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
          width: (extent.width * pitchMm) / MM_PER_INCH,
          height: (extent.height * pitchMm) / MM_PER_INCH,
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
