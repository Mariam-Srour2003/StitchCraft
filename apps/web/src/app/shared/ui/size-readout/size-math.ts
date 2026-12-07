import { craftProfile } from '@hobbygrid/color';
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
 * come out slightly smaller. Seed beads size by the bead's width as
 * charted (`fabricCountOrDrillSizeMm`), with the lattice adding the bead's
 * height-to-width ratio and the half-bead stagger.
 */
export function computeFinishedSize(
  type: PatternType,
  gridWidth: number,
  gridHeight: number,
  fabricCountOrDrillSizeMm: number,
  lattice: CellLattice = SQUARE_LATTICE,
): FinishedSize | null {
  if (fabricCountOrDrillSizeMm <= 0) return null;

  const extent = latticeExtent(lattice, gridWidth, gridHeight);
  const inches =
    craftProfile(type).sizing !== 'fabric-count'
      ? {
          width: (extent.width * fabricCountOrDrillSizeMm) / MM_PER_INCH,
          height: (extent.height * fabricCountOrDrillSizeMm) / MM_PER_INCH,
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
