import type { DitherMode, PatternType } from '@hobbygrid/types';

/**
 * Everything that differs between crafts, in one definition per craft.
 *
 * Screens and the API ask the profile ("is this craft placed piece by
 * piece?", "what is one cell called?") instead of comparing pattern types
 * inline, so adding a hobby means adding a profile (and, if it has its own
 * colours, a catalogue) rather than touching every file that branches on
 * the type.
 */
export interface CraftProfile {
  type: PatternType;
  /** Name shown in lists and menus, e.g. "Fuse beads". */
  label: string;
  /** Shorter name for the converter's craft switch, e.g. "Fuse Beads". */
  shortLabel: string;
  /** What a counted cell is called, capitalised plural: "Stitches", "Beads". */
  cellNoun: 'Stitches' | 'Drills' | 'Beads' | 'Tiles' | 'Squares';
  /** Heading of the colour legend, named after what each colour is bought as. */
  legendTitle: string;
  /**
   * How the finished piece is measured: by fabric count (stitches per inch),
   * by the drill's size in mm, by the bead line's bead size in mm, by tile
   * size plus grout gap in mm, or by the finished fabric square in inches.
   */
  sizing: 'fabric-count' | 'drill-size' | 'bead-line' | 'tile-size' | 'quilt-square';
  /** Which colours conversion matches against. */
  palette: 'dmc' | 'beads';
  /**
   * Shown where colours are chosen when the palette is only a stand-in for
   * the craft's own materials (DMC used as a colour reference for tiles or
   * fabric, which have no openly licensed colour chart).
   */
  paletteNote?: string;
  /** The view a pattern opens in; `edit` and `read` differ only for cross-stitch. */
  view: { edit: CraftView; read: CraftView };
  /**
   * Bold guide lines at each pegboard edge (fuse beads) or each tile sheet's
   * edge (mosaics) instead of every 10 cells; false for the usual 10.
   */
  boardGuides: false | 'pegboard' | 'tile-sheet';
  /**
   * Extra sections the chart PDF and the pattern page add for this craft: a
   * sheet map (which tiles go on which sheet), the fabric cutting list, and
   * the row-by-row piecing order.
   */
  chartPages?: readonly ChartPage[];
  /** Half and quarter stitches can be drawn. */
  partialStitches: boolean;
  /**
   * Whether "hours left at your pace" means anything: true where the work
   * is one cell after another at a roughly steady rate (stitches, drills,
   * beads), so cells left divided by the per-hour pace from Settings is a
   * fair estimate. False where time isn't spent cell by cell: painting
   * fills whole regions, a mosaic's time goes into cutting, setting whole
   * sheets, grouting and curing, and a quilt's into cutting strips and
   * sewing seams, pressing, quilting and binding.
   */
  paceEstimate: boolean;
  converter: {
    /** Blending the converter starts with. */
    defaultDither: DitherMode;
    /** Whether blending may be used at all (paint by number needs solid areas). */
    allowsDither: boolean;
    /**
     * Pieces go on one at a time (drills, beads), so a lone colour costs no
     * more than any other piece - unlike a lone stitch, which costs a
     * thread change. Such crafts skip cleanup by default and tolerate more
     * scattered colours before the advisor warns.
     */
    placedPieceByPiece: boolean;
    /** Merges small areas into paintable regions and reports their size. */
    paintRegions: boolean;
    /**
     * Colours the converter starts with. Few for crafts where every extra
     * colour is another sheet of tiles or another fabric to buy.
     */
    defaultColorCount: number;
  };
  /** How the shopping list groups and counts what to buy. */
  shopping: {
    group: 'threads' | 'drills' | 'beads' | 'paints' | 'tiles' | 'fabric';
    /** Unit bought, or null when the craft isn't bought by count (paints). */
    unit: 'skein' | 'bag' | 'pack' | 'sheet' | 'yard' | null;
    columnLabel: 'Skeins' | 'Drill bags' | 'Bead packs' | 'Tile sheets' | 'Yards' | null;
  };
}

/** Ways a grid can be drawn by default (a subset of the editor's render modes). */
export type CraftView = 'block' | 'symbol' | 'diamond' | 'bead' | 'tile' | 'paint-by-number';

export type ChartPage = 'sheet-map' | 'cutting-list' | 'piecing-order';

const DMC_AS_REFERENCE = (material: string, pieces: string) =>
  `Colours are DMC thread colours, used as a colour reference: there is no openly licensed ${material} colour chart. Match ${pieces} to the swatches by eye, or convert with your own colour set.`;

export const CRAFT_PROFILES: Readonly<Record<PatternType, CraftProfile>> = {
  cross_stitch: {
    type: 'cross_stitch',
    label: 'Cross-stitch',
    shortLabel: 'Cross-Stitch',
    cellNoun: 'Stitches',
    legendTitle: 'Floss legend',
    sizing: 'fabric-count',
    palette: 'dmc',
    // Editing uses solid blocks (easiest to draw on); reading uses the
    // symbol chart (what you stitch from).
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: true,
    paceEstimate: true,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      defaultColorCount: 24,
    },
    shopping: { group: 'threads', unit: 'skein', columnLabel: 'Skeins' },
  },
  color_by_number: {
    type: 'color_by_number',
    label: 'Paint by number',
    shortLabel: 'Color by Number',
    cellNoun: 'Stitches',
    legendTitle: 'Paint legend',
    sizing: 'fabric-count',
    palette: 'dmc',
    view: { edit: 'paint-by-number', read: 'paint-by-number' },
    boardGuides: false,
    partialStitches: false,
    paceEstimate: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: true,
      defaultColorCount: 24,
    },
    shopping: { group: 'paints', unit: null, columnLabel: null },
  },
  diamond: {
    type: 'diamond',
    label: 'Diamond painting',
    shortLabel: 'Diamond',
    cellNoun: 'Drills',
    legendTitle: 'Drill legend',
    sizing: 'drill-size',
    palette: 'dmc',
    view: { edit: 'diamond', read: 'diamond' },
    boardGuides: false,
    partialStitches: false,
    paceEstimate: true,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      defaultColorCount: 24,
    },
    shopping: { group: 'drills', unit: 'bag', columnLabel: 'Drill bags' },
  },
  fuse_bead: {
    type: 'fuse_bead',
    label: 'Fuse beads',
    shortLabel: 'Fuse Beads',
    cellNoun: 'Beads',
    legendTitle: 'Bead legend',
    sizing: 'bead-line',
    palette: 'beads',
    view: { edit: 'bead', read: 'bead' },
    boardGuides: 'pegboard',
    partialStitches: false,
    paceEstimate: true,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      defaultColorCount: 24,
    },
    shopping: { group: 'beads', unit: 'pack', columnLabel: 'Bead packs' },
  },
  mosaic: {
    type: 'mosaic',
    label: 'Mosaic',
    shortLabel: 'Mosaic',
    cellNoun: 'Tiles',
    legendTitle: 'Tile legend',
    sizing: 'tile-size',
    palette: 'dmc',
    paletteNote: DMC_AS_REFERENCE('tile', 'tiles'),
    // Square tiles with the grout showing between them, both ways.
    view: { edit: 'tile', read: 'tile' },
    boardGuides: 'tile-sheet',
    chartPages: ['sheet-map'],
    partialStitches: false,
    paceEstimate: false,
    converter: {
      // Solid areas: a blended tile is still one whole tile of one colour,
      // and every lone colour is another sheet to buy, so blending starts
      // off, cleanup stays on and few colours are used.
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      defaultColorCount: 12,
    },
    shopping: { group: 'tiles', unit: 'sheet', columnLabel: 'Tile sheets' },
  },
  pixel_quilt: {
    type: 'pixel_quilt',
    label: 'Pixel quilt',
    shortLabel: 'Pixel Quilt',
    cellNoun: 'Squares',
    legendTitle: 'Fabric legend',
    sizing: 'quilt-square',
    palette: 'dmc',
    paletteNote: DMC_AS_REFERENCE('fabric', 'fabrics'),
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    chartPages: ['cutting-list', 'piecing-order'],
    partialStitches: false,
    paceEstimate: false,
    converter: {
      // Every colour is another fabric to buy and every lone square more
      // seams, so: no blending, cleanup on, few colours.
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      defaultColorCount: 12,
    },
    shopping: { group: 'fabric', unit: 'yard', columnLabel: 'Yards' },
  },
};

/** The profile for a pattern type. */
export function craftProfile(type: PatternType): CraftProfile {
  return CRAFT_PROFILES[type];
}
