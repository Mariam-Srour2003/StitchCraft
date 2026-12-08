import { craftLattice } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { countLatticeCellsByIndex } from '@hobbygrid/types';

/**
 * Stitch/drill/bead count per palette index, in palette order. Shared by the
 * materials list and PDF legend. On a hexagon or round pegboard only real
 * pegs count.
 */
export function countPaletteUsage(pattern: Pattern): number[] {
  return countLatticeCellsByIndex(
    pattern.grid,
    pattern.width,
    pattern.height,
    pattern.palette.length,
    craftLattice(pattern.type, pattern.meta),
  );
}
