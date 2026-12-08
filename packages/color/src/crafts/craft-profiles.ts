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
  cellNoun: 'Stitches' | 'Drills' | 'Beads';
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
   * One cell's width / height at the default gauge. 1 for square cells;
   * above 1 when a cell is wider than tall (a knit stitch). Screens draw
   * cells and size photos with the pattern's own gauge when it has one.
   */
  cellAspect: number;
  /** The pattern viewer and chart PDF spell the chart out row by row ("Row 3 (RS): 4 A, 2 B"). */
  rowInstructions: boolean;
  /**
   * Stranded colourwork checks in the editor: floats longer than `maxFloat`
   * stitches and rows with more than `maxColorsPerRow` colours. Null for
   * crafts without floats.
   */
  colorworkChecks: { maxFloat: number; maxColorsPerRow: number } | null;
  /**
   * Photos can be converted with the user's own colour set (the beads,
   * yarn or paints they own) instead of the catalogue above.
   */
  allowsCustomColors: boolean;
  /** The view a pattern opens in; `edit` and `read` differ only for cross-stitch. */
  view: { edit: CraftView; read: CraftView };
  /** Bold guide lines at each pegboard edge instead of every 10 cells. */
  boardGuides: boolean;
  /** Half and quarter stitches can be drawn. */
  partialStitches: boolean;
  /**
   * Offer a left-right mirrored view: fuse-bead pieces are ironed from the
   * back or placed face-down, so people check the design as it will lie.
   */
  mirrorView: boolean;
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
  };
  /** How the shopping list groups and counts what to buy. */
  shopping: {
    group: 'threads' | 'drills' | 'beads' | 'paints' | 'yarns';
    /** Unit bought, or null when the craft isn't bought by count (paints, yarn). */
    unit: 'skein' | 'bag' | 'pack' | null;
    columnLabel: 'Skeins' | 'Drill bags' | 'Bead packs' | null;
  };
}

/** Ways a grid can be drawn by default (a subset of the editor's render modes). */
export type CraftView = 'block' | 'symbol' | 'diamond' | 'bead' | 'paint-by-number';

export const CRAFT_PROFILES: Readonly<Record<PatternType, CraftProfile>> = {
  cross_stitch: {
    type: 'cross_stitch',
    label: 'Cross-stitch',
    shortLabel: 'Cross-Stitch',
    cellNoun: 'Stitches',
    sizing: 'fabric-count',
    palette: 'dmc',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    // Editing uses solid blocks (easiest to draw on); reading uses the
    // symbol chart (what you stitch from).
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: true,
    mirrorView: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
    },
    shopping: { group: 'threads', unit: 'skein', columnLabel: 'Skeins' },
  },
  color_by_number: {
    type: 'color_by_number',
    label: 'Paint by number',
    shortLabel: 'Color by Number',
    cellNoun: 'Stitches',
    sizing: 'fabric-count',
    palette: 'dmc',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'paint-by-number', read: 'paint-by-number' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: true,
      focusFacesByDefault: false,
    },
    shopping: { group: 'paints', unit: null, columnLabel: null },
  },
  diamond: {
    type: 'diamond',
    label: 'Diamond painting',
    shortLabel: 'Diamond',
    cellNoun: 'Drills',
    sizing: 'drill-size',
    palette: 'dmc',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'diamond', read: 'diamond' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      focusFacesByDefault: true,
    },
    shopping: { group: 'drills', unit: 'bag', columnLabel: 'Drill bags' },
  },
  fuse_bead: {
    type: 'fuse_bead',
    label: 'Fuse beads',
    shortLabel: 'Fuse Beads',
    cellNoun: 'Beads',
    sizing: 'bead-line',
    palette: 'beads',
    paletteNote: null,
    defaultGauge: null,
    cellAspect: 1,
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'bead', read: 'bead' },
    boardGuides: true,
    partialStitches: false,
    mirrorView: true,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
      focusFacesByDefault: true,
    },
    shopping: { group: 'beads', unit: 'pack', columnLabel: 'Bead packs' },
  },
  knit_colorwork: {
    type: 'knit_colorwork',
    label: 'Knitting colourwork',
    shortLabel: 'Knitting',
    cellNoun: 'Stitches',
    sizing: 'gauge',
    // Yarn has no single brand catalogue, so DMC's colour range stands in as
    // a reference for matching photo colours; the knitter picks any yarn.
    palette: 'dmc',
    paletteNote: 'DMC colours are a colour reference: choose any yarn in a similar shade.',
    allowsCustomColors: true,
    // A common stockinette gauge, "20 sts and 28 rows = 4in / 10cm"
    // (Ysolda, "Gauge 101"). Knit stitches are wider than they are tall, so
    // one stitch is 28/20 = 1.4 times as wide as a row is tall.
    defaultGauge: { stitches: 20, rows: 28 },
    cellAspect: 28 / 20,
    rowInstructions: true,
    // Floats longer than about 5 stitches (about an inch) should be caught
    // (Purl Soho, "Trapping Floats"; Wikipedia, "Fair Isle (technique)": 3-5
    // stitches), and stranded knitting works two colours per row.
    colorworkChecks: { maxFloat: 5, maxColorsPerRow: 2 },
    view: { edit: 'block', read: 'block' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
      focusFacesByDefault: true,
    },
    shopping: { group: 'yarns', unit: null, columnLabel: null },
  },
};

/** The profile for a pattern type. */
export function craftProfile(type: PatternType): CraftProfile {
  return CRAFT_PROFILES[type];
}
