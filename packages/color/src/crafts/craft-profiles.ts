import type {
  BeadStitch,
  CellLattice,
  DitherMode,
  LatticeOffset,
  PatternType,
} from '@hobbygrid/types';
import { SQUARE_LATTICE } from '@hobbygrid/types';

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
  cellNoun: 'Stitches' | 'Drills' | 'Beads' | 'Knots';
  /**
   * How the finished piece is measured: by fabric count (stitches per inch),
   * by the drill's size in mm, by the bead line's bead size in mm, by the
   * knitter's gauge (stitches and rows per 10 cm), by the canvas mesh
   * (holes per inch, see `canvas`) or by the seed bead's width and height in
   * mm (`seedBead`).
   */
  sizing: 'fabric-count' | 'drill-size' | 'bead-line' | 'gauge' | 'canvas-mesh' | 'seed-bead';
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
   * One cell's WIDTH / HEIGHT as charted (the default stitch, default gauge).
   * 1 for square cells; above 1 when a cell is wider than tall (a knit
   * stitch), below 1 when taller than wide (a seed bead in peyote).
   * craftLattice turns it into the lattice's height / width.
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
  /**
   * Shown where colours are picked when the palette is only a stand-in for
   * the craft's own materials (e.g. DMC as a reference for tapestry wool).
   */
  colourNote?: string;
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
    /** Colours the converter starts with; 24 when not set. */
    defaultColorCount?: number;
    /**
     * Cleanup also repaints areas smaller than this many cells into a
     * neighbour (beyond removing lone cells), for crafts where small specks
     * of colour read as noise.
     */
    cleanupMinRegion?: number;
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
      | 'rug-yarn';
    /**
     * Unit bought, or null when the craft isn't bought by count (paints,
     * knitting yarn). Needlepoint yarn is estimated by length (yards);
     * latch-hook yarn is bought in packs of pre-cut pieces.
     */
    unit: 'skein' | 'bag' | 'pack' | 'yard' | 'gram' | null;
    columnLabel: MaterialColumnLabel | null;
    /** Sold by weight: pieces per unit (seed beads per gram). */
    perUnit?: number;
    /** Sold by weight: share bought on top as spares. */
    spareFraction?: number;
  };
}

/** One stitch of a staggered-lattice craft. */
export interface CraftStitch {
  label: string;
  /** Which way every other line of beads is pushed by half a bead. */
  offset: Exclude<LatticeOffset, 'none'>;
  /**
   * The bead lies turned a quarter turn compared with `seedBead`
   * (brick stitch's beads have their holes upright), so the cell's width
   * and height swap.
   */
  turned: boolean;
}

export type MaterialColumnLabel =
  'Skeins' | 'Drill bags' | 'Bead packs' | 'Yarn (yards)' | 'Yarn packs' | 'Grams';

/** How a canvas craft is sized: holes per inch, and the bare canvas left around the design. */
export interface CanvasSizing {
  /** Meshes (holes per inch) offered, coarsest first. */
  meshes: readonly number[];
  defaultMesh: number;
  /** Unworked canvas to leave on each side for blocking and finishing, in inches. */
  marginInches: number;
}

/** Ways a grid can be drawn by default (a subset of the editor's render modes). */
export type CraftView =
  'block' | 'symbol' | 'diamond' | 'bead' | 'pile' | 'seed-bead' | 'paint-by-number';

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
  needlepoint: {
    type: 'needlepoint',
    label: 'Needlepoint',
    shortLabel: 'Needlepoint',
    cellNoun: 'Stitches',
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
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'symbol' },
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
    shopping: { group: 'canvas-yarn', unit: 'yard', columnLabel: 'Yarn (yards)' },
  },
  latch_hook: {
    type: 'latch_hook',
    label: 'Latch hook',
    shortLabel: 'Latch Hook',
    cellNoun: 'Knots',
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
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'block', read: 'pile' },
    boardGuides: false,
    partialStitches: false,
    mirrorView: false,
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
    },
    shopping: { group: 'rug-yarn', unit: 'pack', columnLabel: 'Yarn packs' },
  },
  bead_weaving: {
    type: 'bead_weaving',
    label: 'Bead weaving',
    shortLabel: 'Bead Weaving',
    cellNoun: 'Beads',
    sizing: 'seed-bead',
    // Width / height, as for every craft: a Delica in peyote is taller than wide.
    cellAspect: DELICA_11.widthMm / DELICA_11.heightMm,
    seedBead: { name: DELICA_11.name, widthMm: DELICA_11.widthMm, heightMm: DELICA_11.heightMm },
    stitches: {
      default: 'peyote',
      options: {
        peyote: { label: 'Peyote', offset: 'columns', turned: false },
        brick: { label: 'Brick', offset: 'rows', turned: true },
      },
    },
    // No openly licensed seed-bead colour list is bundled yet, so photos are
    // matched to DMC colours and the stitcher picks the nearest beads.
    palette: 'dmc',
    paletteNote:
      'Closest colours (DMC shades): match each to the seed bead you have, or convert with your own colour set.',
    defaultGauge: null,
    rowInstructions: false,
    colorworkChecks: null,
    allowsCustomColors: true,
    view: { edit: 'seed-bead', read: 'seed-bead' },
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
    shopping: {
      group: 'seedBeads',
      unit: 'gram',
      columnLabel: 'Grams',
      perUnit: DELICA_11.perGram,
      spareFraction: 0.05,
    },
  },
};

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
 * How a pattern's cells are laid out: square for most crafts; staggered
 * with tall (peyote) or, turned, wide (brick) cells for bead weaving.
 */
export function craftLattice(type: PatternType, stitch?: BeadStitch): CellLattice {
  const profile = craftProfile(type);
  const chosen = craftStitch(type, stitch);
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
