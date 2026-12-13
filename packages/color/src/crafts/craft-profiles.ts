import type {
  BeadStitch,
  BoardShape,
  CellLattice,
  DitherMode,
  LatticeOffset,
  LatticeOutline,
  PatternMeta,
  PatternType,
  WordChartLayout,
} from '@hobbygrid/types';
import { pegboardLattice, SQUARE_LATTICE } from '@hobbygrid/types';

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
  /** What a counted cell is called, capitalised plural: "Stitches", "Beads", "Tiles" (C2C). */
  cellNoun: CellNoun;
  /**
   * Crafts with several techniques (crochet) share a family: screens show one
   * choice for the family ("Crochet") and a style choice under it, each style
   * being its own pattern type with its own profile. Null for single-style crafts.
   */
  family: { id: string; label: string; styleLabel: string } | null;
  /** How the craft is worked, for headings like "Will it knit?". */
  verb: 'stitch' | 'paint' | 'place' | 'knit' | 'crochet' | 'knot' | 'punch';
  /** Heading of the colour legend, named after what each colour is bought as. */
  legendTitle: string;
  /**
   * How the finished piece is measured: by fabric count (stitches per inch),
   * by the drill's size in mm, by the bead line's bead size in mm, by the
   * knitter's gauge (stitches and rows per 10 cm), by the canvas mesh
   * (holes per inch, see `canvas`) or by the seed bead's width and height in
   * mm (`seedBead`), by tile size plus grout gap in mm (mosaics), or by the
   * finished fabric square in inches (pixel quilts).
   */
  sizing:
    | 'fabric-count'
    | 'drill-size'
    | 'bead-line'
    | 'gauge'
    | 'canvas-mesh'
    | 'seed-bead'
    | 'tile-size'
    | 'quilt-square';
  /** Canvas crafts (sizing 'canvas-mesh'): the meshes sold and the usual one. */
  canvas?: CanvasSizing;
  /** Seed-bead crafts: the bead the chart is drawn for, as it sits in the default stitch. */
  seedBead?: { name: string; widthMm: number; heightMm: number };
  /**
   * Crafts worked on a staggered lattice (bead weaving): the stitches to
   * choose from and the one a new pattern starts with. Absent for crafts on
   * a square grid.
   */
  stitches?: { default: BeadStitch; options: Readonly<Record<BeadStitch, CraftStitch>> };
  /**
   * Crafts placed on pegboards that come in several shapes (fuse beads):
   * the shapes to choose from and the one a new pattern starts with.
   */
  boards?: { default: BoardShape; options: Readonly<Record<BoardShape, CraftBoard>> };
  /** Which colours conversion matches against. */
  palette: 'dmc' | 'beads';
  /**
   * Shown wherever colours are picked when the palette is only a reference
   * (knitting: DMC colours stand in for any yarn; bead weaving: DMC shades
   * stand in for seed beads); null when the colours are what you buy.
   */
  paletteNote: string | null;
  /**
   * Stitches and rows per 10 cm a new pattern starts with, for crafts sized
   * by gauge; null otherwise. The user can change it per pattern.
   */
  defaultGauge: { stitches: number; rows: number } | null;
  /**
   * Labels for the two gauge numbers and a hint under them, for crafts sized
   * by gauge (a C2C gauge counts tiles, filet counts blocks); null otherwise.
   */
  gaugeLabels: { stitches: string; rows: string; short: string; hint: string } | null;
  /**
   * One cell's WIDTH / HEIGHT as charted (the default stitch, default gauge).
   * 1 for square cells; above 1 when a cell is wider than tall (a knit
   * stitch), below 1 when taller than wide (a seed bead in peyote).
   * craftLattice turns it into the lattice's height / width.
   */
  cellAspect: number;
  /**
   * Written instructions in the pattern viewer and chart PDF, or null:
   * `rows` spells the chart out row by row ("Row 3 (RS): 4 A, 2 B"),
   * `diagonals` tile diagonal by tile diagonal for corner-to-corner crochet
   * ("Row 5 (↗, increase): 2 A, 1 B, 2 A"), `mesh` filled and open blocks for
   * filet crochet ("Row 2 (WS): 3 open, 2 filled").
   */
  instructions: CraftInstructions | null;
  /**
   * Colourwork checks in the editor: floats longer than `maxFloat` stitches
   * (null: no floats to check, e.g. tapestry crochet, where the carried yarn
   * is worked over) and rows with more than `maxColorsPerRow` colours. Null
   * for crafts without such checks.
   */
  colorworkChecks: { maxFloat: number | null; maxColorsPerRow: number } | null;
  /** What the editor suggests for a row with too many colours; null without colourwork checks. */
  tooManyColorsAdvice: string | null;
  /**
   * Most colours a pattern can sensibly use (filet crochet: one thread, the
   * rest is open mesh); the editor warns above it. Null for no limit.
   */
  colorLimit: number | null;
  /**
   * Photos can be converted with the user's own colour set (the beads,
   * yarn or paints they own) instead of the catalogue above.
   */
  allowsCustomColors: boolean;
  /**
   * Shown where colours are picked when the palette is only a stand-in for
   * the craft's own materials (e.g. DMC as a reference for tapestry wool).
   */
  colourNote?: string;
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
   * Offer a left-right mirrored view: fuse-bead pieces are ironed from the
   * back or placed face-down, so people check the design as it will lie.
   */
  mirrorView: boolean;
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
  /**
   * Exports include machine embroidery files (DST, EXP) that sew each full
   * cell as a cross. Only for crafts sewn with thread on fabric.
   */
  machineEmbroidery: boolean;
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
     * Subject weighting starts on when a face is found: the palette spends
     * more of its colours on the face. Off for paint by number, whose few
     * flat colours must make areas big enough to paint, not facial shading.
     */
    focusFacesByDefault: boolean;
    /**
     * Colours the converter starts with. Few for crafts where every extra
     * colour is another sheet of tiles or another fabric to buy (or, for
     * latch hook, another colour of pre-cut yarn).
     */
    defaultColorCount: number;
    /**
     * Cleanup also repaints areas smaller than this many cells into a
     * neighbour (beyond removing lone cells), for crafts where small specks
     * of colour read as noise.
     */
    cleanupMinRegion?: number;
    /**
     * Two-level conversion (filet crochet): instead of choosing colours, the
     * photo's brightness is cut at a threshold (automatic by Otsu's method,
     * or the user's cut-off). Darker cells become filled blocks in this DMC
     * thread; lighter ones become open mesh (empty cells). Null for crafts
     * converted to a colour palette.
     */
    twoLevel: { threadCode: string } | null;
  };
  /** How the shopping list groups and counts what to buy. */
  shopping: {
    group:
      | 'threads'
      | 'drills'
      | 'beads'
      | 'seedBeads'
      | 'paints'
      | 'yarns'
      | 'canvas-yarn'
      | 'rug-yarn'
      | 'tiles'
      | 'fabric';
    /** What the counts in the yarn list are, e.g. "stitches", "tiles", "filled blocks". */
    countLabel: string;
    /**
     * Unit bought, or null when the craft isn't bought by count (paints,
     * knitting yarn). Needlepoint yarn is estimated by length (yards);
     * latch-hook yarn is bought in packs of pre-cut pieces.
     */
    unit: 'skein' | 'bag' | 'pack' | 'yard' | 'gram' | 'sheet' | null;
    columnLabel: MaterialColumnLabel | null;
    /** Sold by weight: pieces per unit (seed beads per gram). */
    perUnit?: number;
    /** Sold by weight: share bought on top as spares. */
    spareFraction?: number;
    /**
     * What shops list it as, for "where to buy" links: DMC floss, DMC-numbered
     * diamond drills, the pattern's bead line (brand from its catalogue), or
     * null when there's nothing to search for by code: paints, and crafts whose
     * DMC colours are only a reference for yarn, wool, seed beads, tiles or fabric.
     */
    buyAs: 'dmc-thread' | 'dmc-drill' | 'bead-line' | null;
  };
  /**
   * Beginner mode (kids and first-timers). Only crafts that have this are
   * offered there; the rest stay in the full converter.
   */
  beginner?: BeginnerProfile;
}

/** The three sizes beginner mode offers instead of a width field. */
export type BeginnerSize = 'small' | 'medium' | 'large';

export const BEGINNER_SIZES: readonly BeginnerSize[] = ['small', 'medium', 'large'];

export interface BeginnerProfile {
  /** One sentence a child understands: what you actually do. */
  blurb: string;
  /** Pattern width in cells for each size; the height follows the photo's shape. */
  widths: Readonly<Record<BeginnerSize, number>>;
  /** The most colours a beginner pattern uses: fewer colours, fewer mix-ups. */
  maxColors: number;
  /** "How to make it" in three or four plain steps. */
  howTo: {
    steps: readonly string[];
    /** Shown with a warning style, e.g. who should do the ironing. */
    safety?: string;
  };
}

/** One stitch of a staggered-lattice craft. */
export interface CraftStitch {
  label: string;
  /** Which way every other line of beads is pushed by half a bead; 'none' on a loom (#59). */
  offset: LatticeOffset;
  /**
   * The bead lies turned a quarter turn compared with `seedBead`
   * (brick stitch's beads have their holes upright), so the cell's width
   * and height swap.
   */
  turned: boolean;
}

export type MaterialColumnLabel =
  | 'Skeins'
  | 'Drill bags'
  | 'Bead packs'
  | 'Yarn (yards)'
  | 'Yarn packs'
  | 'Grams'
  | 'Tile sheets'
  | 'Yards';

/** How a canvas craft is sized: holes per inch, and the bare canvas left around the design. */
export interface CanvasSizing {
  /** Meshes (holes per inch) offered, coarsest first. */
  meshes: readonly number[];
  defaultMesh: number;
  /** Unworked canvas to leave on each side for blocking and finishing, in inches. */
  marginInches: number;
  /**
   * Plastic canvas (#59): the sheet sold at each mesh, in inches. The piece
   * is cut out of it along the bars, so there is no margin; a design bigger
   * than one sheet is stitched in pieces and joined.
   */
  sheets?: Readonly<Partial<Record<number, { widthIn: number; heightIn: number }>>>;
  /** How the canvas is cut and finished, shown beside its size. */
  finishingNote?: string;
  /**
   * What the count measures, when it isn't the canvas's holes per inch: punch
   * needle counts stitches per inch on monk's cloth. Read as "8 stitches per inch".
   */
  meshUnit?: string;
}

/** One pegboard shape of a pegboard craft. */
export interface CraftBoard {
  label: string;
  /**
   * Null for square boards (pegs on a square grid; designs tile across as
   * many boards as they need). Otherwise the board's outline: its pegs are
   * hexagonally packed and a design fills one board.
   */
  outline: LatticeOutline | null;
  /** Shaped boards: pegs across the widest row a new design starts with. */
  defaultPegsAcross?: number;
}

/**
 * Hama Midi's large hexagonal pegboard (SKU 276) has 721 pegs: a centred
 * hexagonal number, 3 x 16 x 15 + 1, so 16 pegs along each side and 31
 * across the middle row. Hama's mini hexagonal board (SKU 594) also has 721.
 */
export const HEXAGON_BOARD_PEGS_ACROSS = 31;

/**
 * Pegs across a new round board. Hama's large round midi board (SKU 221) is
 * listed with 631 pegs, but its exact layout isn't published, so this is a
 * labelled estimate of similar size: a circle 27 pegs across holds 613
 * hexagonally packed pegs. Users pick the size they have.
 */
export const ROUND_BOARD_PEGS_ACROSS = 27;

/** Ways a grid can be drawn by default (a subset of the editor's render modes). */
export type CraftView =
  | 'block'
  | 'symbol'
  | 'diamond'
  | 'bead'
  | 'pile'
  | 'seed-bead'
  | 'paint-by-number'
  | 'filet'
  | 'tile';

/** Colours the converter starts with unless the craft says otherwise. */
export const DEFAULT_COLOR_COUNT = 24;

/**
 * Colours for crafts that only have a DMC stand-in. Tapestry wool and rug
 * yarn colour cards aren't openly licensed, so the chart names the closest
 * stranded cotton and the stitcher matches it by eye.
 */
const STRANDED_COTTON_REFERENCE =
  'Colours are the closest stranded-cotton (DMC) reference, not a wool shade card: match your yarn to them by eye.';

/**
 * Miyuki Delica 11/0: about 1.3 mm along the hole and 1.6 mm across. In
 * peyote the holes run across the piece, so each bead is 1.3 mm wide and
 * 1.6 mm tall on the chart; about 200 beads weigh a gram.
 */
export const DELICA_11 = { name: 'Delica 11/0', widthMm: 1.3, heightMm: 1.6, perGram: 200 };

export type CellNoun =
  'Stitches' | 'Drills' | 'Beads' | 'Knots' | 'Tiles' | 'Blocks' | 'Squares' | 'Loops';

/** See `CraftProfile.instructions`. */
export interface CraftInstructions {
  layout: 'rows' | 'diagonals' | 'mesh' | 'knots';
  /** Can be worked in the round as well as flat (a flat / in the round choice shows). */
  rounds: boolean;
  /** Stitch named in each step ("4 sc in A"), or null to just count ("4 A"). */
  stitch: string | null;
}

export type ChartPage = 'sheet-map' | 'cutting-list' | 'piecing-order';

const DMC_AS_REFERENCE = (material: string, pieces: string) =>
  `Colours are DMC thread colours, used as a colour reference: there is no openly licensed ${material} colour chart. Match ${pieces} to the swatches by eye, or convert with your own colour set.`;

const CROCHET_NOTE = 'DMC colours are a colour reference: choose any yarn in a similar shade.';

/**
 * Crochet colourwork: three techniques, each its own pattern type because
 * almost everything a profile describes differs between them (cell shape,
 * instructions, checks, conversion). They share the `crochet` family so
 * screens offer "Crochet" once, with a style choice.
 */
const CROCHET_PROFILES: Readonly<
  Record<'crochet_c2c' | 'crochet_tapestry' | 'crochet_filet', CraftProfile>
> = {
  crochet_c2c: {
    type: 'crochet_c2c',
    label: 'Crochet: corner-to-corner (C2C)',
    shortLabel: 'Crochet',
    cellNoun: 'Tiles',
    family: { id: 'crochet', label: 'Crochet', styleLabel: 'Corner-to-corner' },
    verb: 'crochet',
    legendTitle: 'Yarn legend',
    sizing: 'gauge',
    palette: 'dmc',
    paletteNote: CROCHET_NOTE,
    // Each tile (ch 3 + 3 dc) is square. "5.5 tiles = 4 in" in worsted yarn
    // with a 5 mm hook (gauge of a Make & Do Crew C2C pattern,
    // makeanddocrew.com/?p=29147), used per 10 cm.
    defaultGauge: { stitches: 5.5, rows: 5.5 },
    gaugeLabels: {
      stitches: 'Tiles across per 10 cm',
      rows: 'Tiles up per 10 cm',
      short: 'tiles',
      hint: 'From your swatch. Each square of the chart is one C2C tile (3 dc).',
    },
    cellAspect: 1,
    instructions: { layout: 'diagonals', rounds: false, stitch: null },
    // Each colour change in C2C is a new bobbin, not a carried strand: no float check.
    colorworkChecks: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null, countLabel: 'tiles', buyAs: null },
  },
  crochet_tapestry: {
    type: 'crochet_tapestry',
    label: 'Crochet: tapestry (single crochet)',
    shortLabel: 'Crochet',
    cellNoun: 'Stitches',
    family: { id: 'crochet', label: 'Crochet', styleLabel: 'Tapestry' },
    verb: 'crochet',
    legendTitle: 'Yarn legend',
    sizing: 'gauge',
    palette: 'dmc',
    paletteNote: CROCHET_NOTE,
    // "12 sts + 14 rows = 4 in. (10 cm) in sc" in medium/worsted yarn (Lion
    // Brand, "City Blocks Afghan" gauge), inside the Craft Yarn Council's
    // 11-14 sc per 4 in for medium (4) yarn. A stitch is then 14/12 times as
    // wide as a row is tall; the crocheter's own gauge decides the shape.
    defaultGauge: { stitches: 12, rows: 14 },
    gaugeLabels: {
      stitches: 'Stitches per 10 cm',
      rows: 'Rows per 10 cm',
      short: 'sts',
      hint:
        'From your single-crochet swatch. Cells take the shape of your stitches, so the ' +
        'picture keeps its proportions.',
    },
    cellAspect: 14 / 12,
    instructions: { layout: 'rows', rounds: true, stitch: 'sc' },
    // Tapestry crochet works over the carried yarn, so nothing floats; it is
    // usually worked with two colours at a time (Yarnspirations, "Ultimate
    // Beginner's Guide to Tapestry Crochet").
    colorworkChecks: { maxFloat: null, maxColorsPerRow: 2 },
    tooManyColorsAdvice:
      'each extra carried yarn makes the fabric thicker and shows through; carry fewer there',
    colorLimit: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'stitches',
      buyAs: null,
    },
  },
  crochet_filet: {
    type: 'crochet_filet',
    label: 'Crochet: filet',
    shortLabel: 'Crochet',
    cellNoun: 'Blocks',
    family: { id: 'crochet', label: 'Crochet', styleLabel: 'Filet' },
    verb: 'crochet',
    legendTitle: 'Thread legend',
    sizing: 'gauge',
    palette: 'dmc',
    paletteNote: 'Filet uses one thread; the DMC colour is a reference for its shade.',
    // About 10.5 meshes and 9.8 rows per 10 cm in size 10 cotton thread
    // ("Tr, ch 3 4 times = 1 1/2 inches", "5 tr rnds = 2 inches": gauge of
    // the "Diamond Filet Tablecloth" pattern on Ravelry), rounded to 10 x 10.
    defaultGauge: { stitches: 10, rows: 10 },
    gaugeLabels: {
      stitches: 'Blocks across per 10 cm',
      rows: 'Rows per 10 cm',
      short: 'blocks',
      hint: 'From your swatch. Each square of the chart is one block: filled or open mesh.',
    },
    cellAspect: 1,
    instructions: { layout: 'mesh', rounds: false, stitch: null },
    colorworkChecks: null,
    tooManyColorsAdvice: null,
    colorLimit: 1,
    allowsCustomColors: true,
    view: { edit: 'filet', read: 'filet' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: { threadCode: 'White' },
      defaultColorCount: 24,
    },
    shopping: {
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'filled blocks',
      buyAs: null,
    },
  },
};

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
    family: null,
    verb: 'stitch',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    gaugeLabels: null,
    instructions: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    // Editing uses solid blocks (easiest to draw on); reading uses the
    // symbol chart (what you stitch from).
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: true,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: true,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'threads',
      unit: 'skein',
      columnLabel: 'Skeins',
      countLabel: 'stitches',
      buyAs: 'dmc-thread',
    },
    beginner: {
      blurb: 'Sew little X-shaped stitches onto fabric with a needle and thread.',
      // On 14-count fabric: about 5, 9 and 13 cm across.
      widths: { small: 30, medium: 50, large: 70 },
      maxColors: 10,
      howTo: {
        steps: [
          'Fold the fabric in half both ways to find the middle, and start from the middle of the pattern too.',
          'Thread the needle with two strands of the first colour.',
          'Make each stitch an X: one slanted stitch, then one crossing back over it.',
          'Finish one colour, tick it off, then start the next.',
        ],
        safety: 'Needles are sharp: keep them in a pin cushion when you stop.',
      },
    },
  },
  color_by_number: {
    type: 'color_by_number',
    label: 'Paint by number',
    shortLabel: 'Color by Number',
    cellNoun: 'Stitches',
    legendTitle: 'Paint legend',
    sizing: 'fabric-count',
    palette: 'dmc',
    family: null,
    verb: 'paint',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    gaugeLabels: null,
    instructions: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'paint-by-number', read: 'paint-by-number' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: false,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: true,
      focusFacesByDefault: false,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: { group: 'paints', unit: null, columnLabel: null, countLabel: 'cells', buyAs: null },
  },
  diamond: {
    type: 'diamond',
    label: 'Diamond painting',
    shortLabel: 'Diamond',
    cellNoun: 'Drills',
    legendTitle: 'Drill legend',
    sizing: 'drill-size',
    palette: 'dmc',
    family: null,
    verb: 'place',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    gaugeLabels: null,
    instructions: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'diamond', read: 'diamond' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'drills',
      unit: 'bag',
      columnLabel: 'Drill bags',
      countLabel: 'drills',
      buyAs: 'dmc-drill',
    },
    beginner: {
      blurb: 'Stick tiny sparkly gems onto a sticky picture, one by one.',
      // With 2.8 mm drills: about 14, 20 and 28 cm across.
      widths: { small: 50, medium: 70, large: 100 },
      maxColors: 12,
      howTo: {
        steps: [
          'Peel back a small piece of the clear film - only the part you are working on.',
          'Pour a few gems of one colour into the tray and shake it gently so they land flat side down.',
          'Press the pen into the wax, pick up a gem and press it onto a matching symbol.',
          'Cover the finished part with the film again and press it flat with your hand.',
        ],
        safety: 'The gems are tiny: keep them away from babies and pets.',
      },
    },
  },
  fuse_bead: {
    type: 'fuse_bead',
    label: 'Fuse beads',
    shortLabel: 'Fuse Beads',
    cellNoun: 'Beads',
    legendTitle: 'Bead legend',
    sizing: 'bead-line',
    palette: 'beads',
    family: null,
    verb: 'place',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    gaugeLabels: null,
    instructions: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'bead', read: 'bead' },
    boardGuides: 'pegboard',
    boards: {
      default: 'square',
      options: {
        square: { label: 'Square', outline: null },
        hexagon: {
          label: 'Hexagon',
          outline: 'hexagon',
          defaultPegsAcross: HEXAGON_BOARD_PEGS_ACROSS,
        },
        round: { label: 'Round', outline: 'round', defaultPegsAcross: ROUND_BOARD_PEGS_ACROSS },
      },
    },
    partialStitches: false,
    mirrorView: true,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'beads',
      unit: 'pack',
      columnLabel: 'Bead packs',
      countLabel: 'beads',
      buyAs: 'bead-line',
    },
    beginner: {
      blurb: 'Put colourful beads on a pegboard, then iron them together.',
      // A 29 x 29 pegboard: small fits well inside one, medium fills one,
      // large is two boards across.
      widths: { small: 22, medium: 29, large: 58 },
      maxColors: 8,
      howTo: {
        steps: [
          'Put the beads on the pegboard, one colour at a time, following your pattern.',
          'Cover the beads with ironing paper.',
          'Iron gently in small circles for about 15 seconds, until the beads stick together.',
          'Let it cool under a heavy book so it stays flat, then peel off the paper.',
        ],
        safety: 'A grown-up should do the ironing: the iron and the beads get very hot.',
      },
    },
  },
  knit_colorwork: {
    type: 'knit_colorwork',
    label: 'Knitting colourwork',
    shortLabel: 'Knitting',
    cellNoun: 'Stitches',
    sizing: 'gauge',
    family: null,
    verb: 'knit',
    legendTitle: 'Yarn legend',
    // Yarn has no single brand catalogue, so DMC's colour range stands in as
    // a reference for matching photo colours; the knitter picks any yarn.
    palette: 'dmc',
    paletteNote: 'DMC colours are a colour reference: choose any yarn in a similar shade.',
    allowsCustomColors: true,
    // A common stockinette gauge, "20 sts and 28 rows = 4in / 10cm"
    // (Ysolda, "Gauge 101"). Knit stitches are wider than they are tall, so
    // one stitch is 28/20 = 1.4 times as wide as a row is tall.
    defaultGauge: { stitches: 20, rows: 28 },
    gaugeLabels: {
      stitches: 'Stitches per 10 cm',
      rows: 'Rows per 10 cm',
      short: 'sts',
      hint:
        'From your gauge swatch. Knit stitches are wider than they are tall, so the pattern ' +
        'gets more rows than stitches to keep the picture in proportion.',
    },
    cellAspect: 28 / 20,
    instructions: { layout: 'rows', rounds: true, stitch: null },
    // Floats longer than about 5 stitches (about an inch) should be caught
    // (Purl Soho, "Trapping Floats"; Wikipedia, "Fair Isle (technique)": 3-5
    // stitches), and stranded knitting works two colours per row.
    colorworkChecks: { maxFloat: 5, maxColorsPerRow: 2 },
    tooManyColorsAdvice: 'consider intarsia or duplicate stitch there',
    colorLimit: null,
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'stitches',
      buyAs: null,
    },
  },
  needlepoint: {
    type: 'needlepoint',
    label: 'Needlepoint',
    shortLabel: 'Needlepoint',
    cellNoun: 'Stitches',
    family: null,
    verb: 'stitch',
    legendTitle: 'Yarn legend',
    // One tent stitch per canvas intersection, so cells are square and the
    // mesh is the stitches per inch. 10, 13 and 18 are the common meshes
    // (needlepoint.com); 12 and 14 are sold too.
    sizing: 'canvas-mesh',
    canvas: { meshes: [10, 12, 13, 14, 18], defaultMesh: 13, marginInches: 2 },
    palette: 'dmc',
    colourNote: STRANDED_COTTON_REFERENCE,
    // The converter shows colourNote; paletteNote stays knitting's own.
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    instructions: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    gaugeLabels: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'canvas-yarn',
      unit: 'yard',
      columnLabel: 'Yarn (yards)',
      countLabel: 'stitches',
      buyAs: null,
    },
  },
  latch_hook: {
    type: 'latch_hook',
    label: 'Latch hook',
    shortLabel: 'Latch Hook',
    cellNoun: 'Knots',
    family: null,
    verb: 'place',
    legendTitle: 'Yarn legend',
    // Rug canvas: 3.75 holes per inch is the most common, 5 also sold
    // (Herrschners, "Learn to latch hook"). One knot per hole.
    sizing: 'canvas-mesh',
    canvas: { meshes: [3.75, 5], defaultMesh: 3.75, marginInches: 2 },
    palette: 'dmc',
    colourNote: STRANDED_COTTON_REFERENCE,
    // The converter shows colourNote; paletteNote stays knitting's own.
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    instructions: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    gaugeLabels: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'pile' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      // In a shaggy pile, a single knot of another colour is noise rather
      // than shading: no blending, few colours, and cleanup clears specks
      // up to three knots, not just lone ones.
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      defaultColorCount: 10,
      cleanupMinRegion: 4,
      twoLevel: null,
    },
    shopping: {
      group: 'rug-yarn',
      unit: 'pack',
      columnLabel: 'Yarn packs',
      countLabel: 'knots',
      buyAs: null,
    },
  },
  punch_needle: {
    type: 'punch_needle',
    label: 'Punch needle',
    shortLabel: 'Punch Needle',
    cellNoun: 'Loops',
    family: null,
    verb: 'punch',
    legendTitle: 'Yarn legend',
    // Punched into monk's cloth with a rug punch needle and worsted or rug
    // yarn: about 7 to 8 stitches per inch with heavy worsted, up to 12 with
    // thinner yarn (Rug Hooking magazine / Oxford Company pattern notes,
    // checked December 2026). The cloth needs a wide margin to grip in the
    // frame. It is punched from the back, so the chart is traced mirrored.
    sizing: 'canvas-mesh',
    canvas: {
      meshes: [6, 8, 10, 12],
      defaultMesh: 8,
      marginInches: 3,
      meshUnit: 'stitches per inch',
      finishingNote:
        "Trace the design mirrored onto the back of the monk's cloth: the loops form on the " +
        'other side. Leave about 3" all round to grip in the frame.',
    },
    palette: 'dmc',
    colourNote: STRANDED_COTTON_REFERENCE,
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    instructions: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    gaugeLabels: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'pile' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: true,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      // Loops blur single stitches: flat areas, few colours, specks cleared.
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      defaultColorCount: 10,
      cleanupMinRegion: 3,
      twoLevel: null,
    },
    shopping: {
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'loops',
      buyAs: null,
    },
  },
  friendship_bracelet: {
    type: 'friendship_bracelet',
    label: 'Friendship bracelet (alpha)',
    shortLabel: 'Bracelet',
    cellNoun: 'Knots',
    family: null,
    verb: 'knot',
    legendTitle: 'Floss legend',
    // Alphas are knotted in embroidery floss, one knot per square: base
    // strings across, a leading string per colour. Tension decides the
    // size: knotters report about 5 to 7 rows per cm (BraceletBook forum,
    // checked December 2026), so 60 rows per 10 cm is the default and the
    // knotter's own count replaces it.
    sizing: 'gauge',
    palette: 'dmc',
    paletteNote: null,
    defaultGauge: { stitches: 50, rows: 60 },
    gaugeLabels: {
      stitches: 'Knots across per 10 cm',
      rows: 'Rows per 10 cm',
      short: 'knots',
      hint:
        'Measure 10 rows of a bracelet you have knotted and scale up: tension changes the ' +
        'size more than anything else.',
    },
    cellAspect: 60 / 50,
    instructions: { layout: 'knots', rounds: false, stitch: null },
    colorworkChecks: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      // Every colour is another leading string to carry: few colours, no dithering specks.
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 6,
      cleanupMinRegion: 2,
    },
    shopping: {
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'knots',
      buyAs: 'dmc-thread',
    },
  },
  plastic_canvas: {
    type: 'plastic_canvas',
    label: 'Plastic canvas',
    shortLabel: 'Plastic Canvas',
    cellNoun: 'Stitches',
    family: null,
    verb: 'stitch',
    legendTitle: 'Yarn legend',
    // Counts are holes per inch: 5, 7, 10 and 14 are the usual ones (Wikipedia,
    // "Plastic canvas"); 7 with worsted yarn is the beginner's mesh. Sheets are
    // 10.5" x 13.5" at 7 and 10 mesh, 8.5" x 11" at 14 mesh (Hobby Lobby, Mary
    // Maxim, checked December 2026). The piece is cut out along the bars, with
    // no margin, and its edges overcast.
    sizing: 'canvas-mesh',
    canvas: {
      meshes: [5, 7, 10, 14],
      defaultMesh: 7,
      marginInches: 0,
      sheets: {
        7: { widthIn: 10.5, heightIn: 13.5 },
        10: { widthIn: 10.5, heightIn: 13.5 },
        14: { widthIn: 8.5, heightIn: 11 },
      },
      finishingNote:
        'Cut the piece out along the bars just outside the design, trim off the nubs, then ' +
        'overcast the edges (or whipstitch pieces together for a box or ornament).',
    },
    palette: 'dmc',
    colourNote: STRANDED_COTTON_REFERENCE,
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    instructions: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    gaugeLabels: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      // Coarse mesh and thick yarn: flat areas of colour read best.
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 12,
    },
    shopping: {
      group: 'canvas-yarn',
      unit: 'yard',
      columnLabel: 'Yarn (yards)',
      countLabel: 'stitches',
      buyAs: null,
    },
  },
  bead_weaving: {
    type: 'bead_weaving',
    label: 'Bead weaving',
    shortLabel: 'Bead Weaving',
    cellNoun: 'Beads',
    family: null,
    verb: 'stitch',
    legendTitle: 'Bead legend',
    sizing: 'seed-bead',
    // Width / height, as for every craft: a Delica in peyote is taller than wide.
    cellAspect: DELICA_11.widthMm / DELICA_11.heightMm,
    seedBead: { name: DELICA_11.name, widthMm: DELICA_11.widthMm, heightMm: DELICA_11.heightMm },
    stitches: {
      default: 'peyote',
      options: {
        peyote: { label: 'Peyote', offset: 'columns', turned: false },
        brick: { label: 'Brick', offset: 'rows', turned: true },
        // Loom: beads lie side by side on the weft, holes across like peyote, in a plain grid.
        loom: { label: 'Loom', offset: 'none', turned: false },
      },
    },
    // No openly licensed seed-bead colour list is bundled yet, so photos are
    // matched to DMC colours and the stitcher picks the nearest beads.
    palette: 'dmc',
    paletteNote:
      'Closest colours (DMC shades): match each to the seed bead you have, or convert with your own colour set.',
    defaultGauge: null,
    instructions: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    gaugeLabels: null,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'seed-bead', read: 'seed-bead' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    paceEstimate: true,
    machineEmbroidery: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 24,
    },
    shopping: {
      group: 'seedBeads',
      countLabel: 'beads',
      unit: 'gram',
      columnLabel: 'Grams',
      perUnit: DELICA_11.perGram,
      spareFraction: 0.05,
      buyAs: null,
    },
  },
  ...CROCHET_PROFILES,

  mosaic: {
    type: 'mosaic',
    label: 'Mosaic',
    shortLabel: 'Mosaic',
    cellNoun: 'Tiles',
    family: null,
    verb: 'place',
    legendTitle: 'Tile legend',
    sizing: 'tile-size',
    palette: 'dmc',
    paletteNote: DMC_AS_REFERENCE('tile', 'tiles'),
    // Square tiles with the grout showing between them, both ways.
    defaultGauge: null,
    gaugeLabels: null,
    cellAspect: 1,
    instructions: null,
    colorworkChecks: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    allowsCustomColors: true,
    view: { edit: 'tile', read: 'tile' },
    boardGuides: 'tile-sheet',
    chartPages: ['sheet-map'],
    partialStitches: false,
    mirrorView: false,
    paceEstimate: false,
    machineEmbroidery: false,
    converter: {
      // Solid areas: a blended tile is still one whole tile of one colour,
      // and every lone colour is another sheet to buy, so blending starts
      // off, cleanup stays on and few colours are used.
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 12,
    },
    shopping: {
      group: 'tiles',
      unit: 'sheet',
      columnLabel: 'Tile sheets',
      countLabel: 'tiles',
      buyAs: null,
    },
  },
  pixel_quilt: {
    type: 'pixel_quilt',
    label: 'Pixel quilt',
    shortLabel: 'Pixel Quilt',
    cellNoun: 'Squares',
    family: null,
    verb: 'stitch',
    legendTitle: 'Fabric legend',
    sizing: 'quilt-square',
    palette: 'dmc',
    paletteNote: DMC_AS_REFERENCE('fabric', 'fabrics'),
    defaultGauge: null,
    gaugeLabels: null,
    cellAspect: 1,
    instructions: null,
    colorworkChecks: null,
    tooManyColorsAdvice: null,
    colorLimit: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    chartPages: ['cutting-list', 'piecing-order'],
    partialStitches: false,
    mirrorView: false,
    paceEstimate: false,
    machineEmbroidery: false,
    converter: {
      // Every colour is another fabric to buy and every lone square more
      // seams, so: no blending, cleanup on, few colours.
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
      twoLevel: null,
      defaultColorCount: 12,
    },
    shopping: {
      group: 'fabric',
      unit: 'yard',
      columnLabel: 'Yards',
      countLabel: 'squares',
      buyAs: null,
    },
  },
};

/** A craft family (crochet) and its styles, or a single craft, as offered on screens. */
export interface CraftChoice {
  /** The family id, or the pattern type for single-style crafts. */
  id: string;
  label: string;
  /** The family's pattern types in order; one entry for single-style crafts. */
  types: PatternType[];
}

/** Crafts as screens offer them: one entry per family, styles grouped under it. */
export function craftChoices(types: readonly PatternType[]): CraftChoice[] {
  const choices: CraftChoice[] = [];
  for (const type of types) {
    const profile = CRAFT_PROFILES[type];
    const id = profile.family?.id ?? type;
    const existing = choices.find((c) => c.id === id);
    if (existing) existing.types.push(type);
    else choices.push({ id, label: profile.family?.label ?? profile.shortLabel, types: [type] });
  }
  return choices;
}

/**
 * Crafts offered in beginner mode, in the order they are shown: the easiest
 * first.
 */
export const BEGINNER_CRAFTS: readonly PatternType[] = (
  ['fuse_bead', 'cross_stitch', 'diamond'] as const
).filter((type) => CRAFT_PROFILES[type].beginner !== undefined);

/** The profile for a pattern type. */
export function craftProfile(type: PatternType): CraftProfile {
  return CRAFT_PROFILES[type];
}

/** Colours the converter starts with for this craft. */
export function defaultColorCount(type: PatternType): number {
  return craftProfile(type).converter.defaultColorCount ?? DEFAULT_COLOR_COUNT;
}

/** Canvas mesh (holes per inch) for a canvas craft, falling back to its usual mesh; null for other crafts. */
export function canvasMesh(type: PatternType, meshCount?: number): number | null {
  const canvas = craftProfile(type).canvas;
  if (!canvas) return null;
  return meshCount && meshCount > 0 ? meshCount : canvas.defaultMesh;
}

/**
 * The stitch a pattern is worked in (its own, else the craft's default), or
 * null for crafts on a square grid.
 */
export function craftStitch(
  type: PatternType,
  stitch?: BeadStitch,
): (CraftStitch & { id: BeadStitch }) | null {
  const stitches = craftProfile(type).stitches;
  if (!stitches) return null;
  const id = stitch && stitches.options[stitch] ? stitch : stitches.default;
  return { id, ...stitches.options[id] };
}

/**
 * The pegboard shape a pattern is placed on (its own, else the craft's
 * default), or null for crafts without shaped boards.
 */
export function craftBoard(
  type: PatternType,
  shape?: BoardShape,
): (CraftBoard & { id: BoardShape }) | null {
  const boards = craftProfile(type).boards;
  if (!boards) return null;
  const id = shape && boards.options[shape] ? shape : boards.default;
  return { id, ...boards.options[id] };
}

/** A pattern's own layout choices: its bead-weaving stitch and its pegboard shape. */
export type LatticeChoice = Pick<PatternMeta, 'beadStitch' | 'boardShape'>;

/**
 * How a pattern's cells are laid out: square for most crafts; staggered
 * with tall (peyote) or, turned, wide (brick) cells for bead weaving; round
 * pegs packed hexagonally inside the outline of a hexagon or round
 * pegboard. Takes the pattern's meta (or just a bead-weaving stitch).
 */
export function craftLattice(
  type: PatternType,
  choice: BeadStitch | LatticeChoice = {},
): CellLattice {
  const { beadStitch, boardShape }: LatticeChoice =
    typeof choice === 'string' ? { beadStitch: choice } : choice;
  const profile = craftProfile(type);
  const outline = craftBoard(type, boardShape)?.outline;
  if (outline) return pegboardLattice(outline);
  const chosen = craftStitch(type, beadStitch);
  if (!chosen) {
    // The lattice's cellAspect is height / width; the profile's is width / height.
    return profile.cellAspect === 1
      ? SQUARE_LATTICE
      : { offset: 'none', cellAspect: 1 / profile.cellAspect };
  }
  return {
    offset: chosen.offset,
    cellAspect: chosen.turned ? profile.cellAspect : 1 / profile.cellAspect,
  };
}

/**
 * Seed-bead crafts: one cell's width and height in mm as charted in this
 * stitch (brick turns the bead, swapping them); null for other crafts.
 */
export function seedBeadCellMm(
  type: PatternType,
  stitch?: BeadStitch,
): { width: number; height: number } | null {
  const bead = craftProfile(type).seedBead;
  if (!bead) return null;
  return craftStitch(type, stitch)?.turned
    ? { width: bead.heightMm, height: bead.widthMm }
    : { width: bead.widthMm, height: bead.heightMm };
}

/**
 * How a pattern's word chart reads its grid, or null when it has none:
 * peyote and brick by their stagger, loom row by row (#59). Shaped
 * pegboards and every other craft have no word chart.
 */
export function wordChartLayoutFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch' | 'boardShape'> = {},
): WordChartLayout | null {
  const stitch = craftStitch(type, meta.beadStitch);
  if (!stitch) return null;
  if (stitch.id === 'loom') return 'loom';
  return stitch.offset === 'none' ? null : stitch.offset;
}

/** How many plastic canvas sheets a design takes, laid either way round. */
export interface CanvasSheetPlan {
  widthIn: number;
  heightIn: number;
  /** Sheets across and down; 1 x 1 when the design fits on one sheet. */
  across: number;
  down: number;
  total: number;
}

/**
 * The sheets a plastic canvas design is cut from (#59), or null for crafts
 * and meshes without a sheet size. Whichever way round takes fewer sheets.
 */
export function canvasSheetPlan(
  type: PatternType,
  width: number,
  height: number,
  meshCount?: number,
): CanvasSheetPlan | null {
  const canvas = craftProfile(type).canvas;
  const mesh = canvasMesh(type, meshCount);
  const sheet = mesh ? canvas?.sheets?.[mesh] : undefined;
  if (!sheet || !mesh || width <= 0 || height <= 0) return null;
  // Holes along each side of the sheet; the design's stitches must fit inside them.
  const holesW = Math.floor(sheet.widthIn * mesh);
  const holesH = Math.floor(sheet.heightIn * mesh);
  const plan = (w: number, h: number) => {
    const across = Math.ceil(w / holesW);
    const down = Math.ceil(h / holesH);
    return { across, down, total: across * down };
  };
  const upright = plan(width, height);
  const turned = plan(height, width);
  const best = turned.total < upright.total ? turned : upright;
  return { widthIn: sheet.widthIn, heightIn: sheet.heightIn, ...best };
}

/** "8-mesh canvas", or "8 stitches per inch" for crafts counted another way. */
export function canvasMeshLabel(type: PatternType, mesh: number): string {
  const unit = craftProfile(type).canvas?.meshUnit;
  return unit ? `${mesh} ${unit}` : `${mesh}-mesh`;
}
