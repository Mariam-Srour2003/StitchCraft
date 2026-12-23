import type { Backstitch } from './backstitch';
import type { Bead3dPieceMeta } from './bead-3d';
import type { EncodedRow } from './grid';
import type { PartialStitch } from './partial-stitch';
import type { PaletteEntry } from './palette.model';

export type PatternType =
  | 'cross_stitch'
  | 'color_by_number'
  | 'diamond'
  | 'fuse_bead'
  | 'knit_colorwork'
  | 'needlepoint'
  | 'plastic_canvas'
  | 'latch_hook'
  | 'bead_weaving'
  | 'crochet_c2c'
  | 'crochet_tapestry'
  | 'crochet_filet'
  | 'mosaic'
  | 'pixel_quilt'
  | 'friendship_bracelet'
  | 'punch_needle';

/** Every pattern type, in the order screens list them. */
export const PATTERN_TYPE_VALUES: readonly PatternType[] = [
  'cross_stitch',
  'color_by_number',
  'diamond',
  'fuse_bead',
  'knit_colorwork',
  'needlepoint',
  'plastic_canvas',
  'latch_hook',
  'bead_weaving',
  'crochet_c2c',
  'crochet_tapestry',
  'crochet_filet',
  'mosaic',
  'pixel_quilt',
  'friendship_bracelet',
  'punch_needle',
];

/**
 * How a knitted or tapestry-crocheted piece is worked: back and forth in
 * rows (turning at each end), or in rounds.
 */
export type KnitMethod = 'flat' | 'round';

/**
 * Seed-bead weaving stitches. Peyote: beads in columns, every other column
 * half a bead lower. Brick: beads in rows, every other row half a bead to
 * the right.
 */
export type BeadStitch = 'peyote' | 'brick' | 'loom';
export const BEAD_STITCH_VALUES: readonly BeadStitch[] = ['peyote', 'brick', 'loom'];

/**
 * What a mosaic is made of (#59). One cell is one piece: a glass or ceramic
 * tile, a 1 x 1 building-brick plate on a baseplate, one square of a
 * puzzle cube's face, or one sticky note on a wall.
 */
export type MosaicMaterial = 'tile' | 'brick' | 'cube' | 'sticky-note' | 'rhinestone';
export const MOSAIC_MATERIAL_VALUES: readonly MosaicMaterial[] = [
  'tile',
  'brick',
  'cube',
  'sticky-note',
  'rhinestone',
];

/** Grout colours a tile mosaic can be shown with. */
export type GroutColor = 'white' | 'grey' | 'black';
export const GROUT_COLOR_VALUES: readonly GroutColor[] = ['white', 'grey', 'black'];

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

/** Diamond painting drill shapes. */
export const DRILL_SHAPES = ['square', 'round'] as const;
export type DrillShape = (typeof DRILL_SHAPES)[number];

/** Usual drill size for each shape, in mm. */
export const DRILL_SIZE_FOR_SHAPE: Record<DrillShape, number> = { square: 2.5, round: 2.8 };

export interface PatternMeta {
  /** Aida fabric count (stitches per inch), cross-stitch/color-by-number only. */
  fabricCount?: number;
  /** Physical drill size in millimetres, diamond painting only (typically 2.5-2.8mm). */
  drillSizeMm?: number;
  /** Diamond painting only: square drills sit edge to edge; round ones sparkle more. Square when absent. */
  drillShape?: DrillShape;
  /** Fuse beads only: which bead line the palette comes from (a BeadCatalogue id, e.g. 'hama-midi'). */
  beadCatalogueId?: string;
  /**
   * Fuse beads only: pegs along one side of the square pegboard the design
   * is split across; on a hexagon or round board, pegs across its widest row.
   */
  boardPegs?: number;
  /** Crafts sized by gauge (knitting, crochet): stitches (or tiles, blocks) per 10 cm in the swatch. */
  stitchGauge?: number;
  /** Crafts sized by gauge: rows per 10 cm in the swatch. */
  rowGauge?: number;
  /**
   * Knitting and tapestry crochet: flat (rows turned at each end) or in the
   * round. Absent means flat.
   */
  knitMethod?: KnitMethod;
  /** Knitting only: the longest float (stitches carried behind the work) before warning. */
  maxFloat?: number;
  /** Canvas crafts (needlepoint, latch hook) only: canvas mesh in holes per inch. */
  meshCount?: number;
  /** Fuse beads only: the pegboard's shape. Square when absent. */
  boardShape?: BoardShape;
  /** Bead weaving only: the stitch, which sets how beads are offset. Peyote when absent. */
  beadStitch?: BeadStitch;
  /** Mosaics only: what the pieces are; glass or ceramic tiles when absent. */
  mosaicMaterial?: MosaicMaterial;
  /**
   * Building-brick mosaics only: studs along one side of the baseplate (16,
   * 32 or 48), which sets the sections of the baseplate map. 32 when absent.
   */
  baseplateStuds?: number;
  /** Tile mosaics only: side of one square tile in mm (10, 12, 20 or 25). */
  tileSizeMm?: number;
  /** Tile mosaics only: grout gap between tiles in mm. */
  groutMm?: number;
  /** Tile mosaics only: grout colour the tile view draws the gaps in. */
  groutColor?: GroutColor;
  /** Pixel quilts only: finished side of one fabric square in inches (1, 1.5, 2 or 2.5). */
  quiltSquareIn?: number;
  createdFrom: 'blank' | 'conversion' | 'copy';
  /**
   * Set on patterns copied from someone else's shared or published pattern:
   * where it came from and under which licence, so the credit travels with it.
   */
  copiedFrom?: PatternCredit;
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
  /** Fuse beads only: this pattern is one flat piece of a 3D project (box, house, ornament). */
  piece3d?: Bead3dPieceMeta;
}

export interface PatternCredit {
  title: string;
  /** How the original author asked to be credited; null when they gave no name. */
  creditName: string | null;
  /** Gallery licence id (see GALLERY_LICENCES), or null for a link-only share. */
  licence: string | null;
  /** Public page of the original at the time of copying, e.g. `/p/<token>`. */
  sourcePath: string;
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
