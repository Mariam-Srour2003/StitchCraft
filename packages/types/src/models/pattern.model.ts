import type { Backstitch } from './backstitch';
import type { EncodedRow } from './grid';
import type { PartialStitch } from './partial-stitch';
import type { PaletteEntry } from './palette.model';

export type PatternType =
  'cross_stitch' | 'color_by_number' | 'diamond' | 'fuse_bead' | 'bead_weaving';

/** Every pattern type, in the order screens list them. */
export const PATTERN_TYPE_VALUES: readonly PatternType[] = [
  'cross_stitch',
  'color_by_number',
  'diamond',
  'fuse_bead',
  'bead_weaving',
];

/**
 * Seed-bead weaving stitches. Peyote: beads in columns, every other column
 * half a bead lower. Brick: beads in rows, every other row half a bead to
 * the right.
 */
export type BeadStitch = 'peyote' | 'brick';
export const BEAD_STITCH_VALUES: readonly BeadStitch[] = ['peyote', 'brick'];

/**
 * Fuse-bead pegboard shapes. Square boards have pegs on a square grid and
 * tile into bigger designs; hexagon and round boards have their pegs on a
 * hexagonal (triangular) lattice - every other row half a peg along, rows
 * sqrt(3)/2 of a peg apart - and a design fills one board.
 */
export type BoardShape = 'square' | 'hexagon' | 'round';
export const BOARD_SHAPE_VALUES: readonly BoardShape[] = ['square', 'hexagon', 'round'];

/** Pegs along one side of a standard square pegboard for 5 mm beads (29 x 29). */
export const DEFAULT_BOARD_PEGS = 29;

export interface PatternMeta {
  /** Aida fabric count (stitches per inch), cross-stitch/color-by-number only. */
  fabricCount?: number;
  /** Physical drill size in millimetres, diamond painting only (typically 2.5-2.8mm). */
  drillSizeMm?: number;
  /** Fuse beads only: which bead line the palette comes from (a BeadCatalogue id, e.g. 'hama-midi'). */
  beadCatalogueId?: string;
  /**
   * Fuse beads only: pegs along one side of the square pegboard the design
   * is split across; on a hexagon or round board, pegs across its widest row.
   */
  boardPegs?: number;
  /** Fuse beads only: the pegboard's shape. Square when absent. */
  boardShape?: BoardShape;
  /** Bead weaving only: the stitch, which sets how beads are offset. Peyote when absent. */
  beadStitch?: BeadStitch;
  createdFrom: 'blank' | 'conversion';
  sourceConversionJobId?: string;
  /** What the converter's cleanup step changed, for patterns made from a photo. */
  conversionCleanup?: {
    strayStitchesRemoved: number;
    colorsMerged: number;
    regionsMerged?: number;
  };
  /**
   * Stitching progress: which cells the stitcher has marked done, RLE-encoded
   * like the grid (1 = done, null = not yet). Optional; absent or mismatched
   * dimensions mean "nothing stitched yet".
   */
  progress?: EncodedRow[];
  /** Outline stitches drawn over the grid. Optional; absent means none. */
  backstitches?: Backstitch[];
  /** Half and quarter stitches. Optional; absent means none. */
  partialStitches?: PartialStitch[];
}

export interface Pattern {
  id: string;
  projectId: string;
  name: string;
  type: PatternType;
  width: number;
  height: number;
  palette: PaletteEntry[];
  grid: EncodedRow[];
  meta: PatternMeta;
  createdAt: string;
  updatedAt: string;
}
