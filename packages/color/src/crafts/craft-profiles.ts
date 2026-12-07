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
  /** What a counted cell is called, capitalised plural: "Stitches", "Beads", "Tiles" (C2C). */
  cellNoun: CellNoun;
  /**
   * Crafts with several techniques (crochet) share a family: screens show one
   * choice for the family ("Crochet") and a style choice under it, each style
   * being its own pattern type with its own profile. Null for single-style crafts.
   */
  family: { id: string; label: string; styleLabel: string } | null;
  /** How the craft is worked, for headings like "Will it knit?". */
  verb: 'stitch' | 'paint' | 'place' | 'knit' | 'crochet';
  /**
   * How the finished piece is measured: by fabric count (stitches per inch),
   * by the drill's size in mm, by the bead line's bead size in mm, or by the
   * knitter's gauge (stitches and rows per 10 cm).
   */
  sizing: 'fabric-count' | 'drill-size' | 'bead-line' | 'gauge';
  /** Which colours conversion matches against. */
  palette: 'dmc' | 'beads';
  /**
   * Shown wherever colours are picked when the palette is only a reference
   * (knitting: DMC colours stand in for any yarn); null when the colours are
   * what you buy.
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
   * One cell's width / height at the default gauge. 1 for square cells;
   * above 1 when a cell is wider than tall (a knit stitch). Screens draw
   * cells and size photos with the pattern's own gauge when it has one.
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
  /** The view a pattern opens in; `edit` and `read` differ only for cross-stitch. */
  view: { edit: CraftView; read: CraftView };
  /** Bold guide lines at each pegboard edge instead of every 10 cells. */
  boardGuides: boolean;
  /** Half and quarter stitches can be drawn. */
  partialStitches: boolean;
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
    group: 'threads' | 'drills' | 'beads' | 'paints' | 'yarns';
    /** What the counts in the yarn list are, e.g. "stitches", "tiles", "filled blocks". */
    countLabel: string;
    /** Unit bought, or null when the craft isn't bought by count (paints, yarn). */
    unit: 'skein' | 'bag' | 'pack' | null;
    columnLabel: 'Skeins' | 'Drill bags' | 'Bead packs' | null;
  };
}

/** Ways a grid can be drawn by default (a subset of the editor's render modes). */
export type CraftView = 'block' | 'symbol' | 'diamond' | 'bead' | 'paint-by-number' | 'filet';

export type CellNoun = 'Stitches' | 'Drills' | 'Beads' | 'Tiles' | 'Blocks';

/** See `CraftProfile.instructions`. */
export interface CraftInstructions {
  layout: 'rows' | 'diagonals' | 'mesh';
  /** Can be worked in the round as well as flat (a flat / in the round choice shows). */
  rounds: boolean;
  /** Stitch named in each step ("4 sc in A"), or null to just count ("4 A"). */
  stitch: string | null;
}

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
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null, countLabel: 'tiles' },
  },
  crochet_tapestry: {
    type: 'crochet_tapestry',
    label: 'Crochet: tapestry (single crochet)',
    shortLabel: 'Crochet',
    cellNoun: 'Stitches',
    family: { id: 'crochet', label: 'Crochet', styleLabel: 'Tapestry' },
    verb: 'crochet',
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
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null, countLabel: 'stitches' },
  },
  crochet_filet: {
    type: 'crochet_filet',
    label: 'Crochet: filet',
    shortLabel: 'Crochet',
    cellNoun: 'Blocks',
    family: { id: 'crochet', label: 'Crochet', styleLabel: 'Filet' },
    verb: 'crochet',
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
    view: { edit: 'filet', read: 'filet' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
      twoLevel: { threadCode: 'White' },
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null, countLabel: 'filled blocks' },
  },
};

export const CRAFT_PROFILES: Readonly<Record<PatternType, CraftProfile>> = {
  cross_stitch: {
    type: 'cross_stitch',
    label: 'Cross-stitch',
    shortLabel: 'Cross-Stitch',
    cellNoun: 'Stitches',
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
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: true,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'threads', unit: 'skein', columnLabel: 'Skeins', countLabel: 'stitches' },
  },
  color_by_number: {
    type: 'color_by_number',
    label: 'Paint by number',
    shortLabel: 'Color by Number',
    cellNoun: 'Stitches',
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
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'paint-by-number', read: 'paint-by-number' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: true,
      twoLevel: null,
    },
    shopping: { group: 'paints', unit: null, columnLabel: null, countLabel: 'cells' },
  },
  diamond: {
    type: 'diamond',
    label: 'Diamond painting',
    shortLabel: 'Diamond',
    cellNoun: 'Drills',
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
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'diamond', read: 'diamond' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'drills', unit: 'bag', columnLabel: 'Drill bags', countLabel: 'drills' },
  },
  fuse_bead: {
    type: 'fuse_bead',
    label: 'Fuse beads',
    shortLabel: 'Fuse Beads',
    cellNoun: 'Beads',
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
    tooManyColorsAdvice: null,
    colorLimit: null,
    view: { edit: 'bead', read: 'bead' },
    boardGuides: true,
    partialStitches: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'beads', unit: 'pack', columnLabel: 'Bead packs', countLabel: 'beads' },
  },
  knit_colorwork: {
    type: 'knit_colorwork',
    label: 'Knitting colourwork',
    shortLabel: 'Knitting',
    cellNoun: 'Stitches',
    sizing: 'gauge',
    family: null,
    verb: 'knit',
    // Yarn has no single brand catalogue, so DMC's colour range stands in as
    // a reference for matching photo colours; the knitter picks any yarn.
    palette: 'dmc',
    paletteNote: 'DMC colours are a colour reference: choose any yarn in a similar shade.',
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
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      twoLevel: null,
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null, countLabel: 'stitches' },
  },
  ...CROCHET_PROFILES,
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

/** The profile for a pattern type. */
export function craftProfile(type: PatternType): CraftProfile {
  return CRAFT_PROFILES[type];
}
