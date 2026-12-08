import type {
  BeadStitch,
  BoardShape,
  CellLattice,
  DitherMode,
  LatticeOffset,
  LatticeOutline,
  PatternMeta,
  PatternType,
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
  /** What a counted cell is called, capitalised plural: "Stitches", "Beads". */
  cellNoun: 'Stitches' | 'Drills' | 'Beads';
  /**
   * How the finished piece is measured: by fabric count (stitches per inch),
   * by the drill's size in mm, by the bead line's bead size in mm, or by the
   * seed bead's width and height in mm (`seedBead`).
   */
  sizing: 'fabric-count' | 'drill-size' | 'bead-line' | 'seed-bead';
  /**
   * One cell's height divided by its width, as charted: 1 for square cells.
   * Seed beads are taller than wide, so photos are sized and charts drawn
   * with taller cells and the picture isn't stretched.
   */
  cellAspect: number;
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
   * Said wherever the palette is shown when its colours only approximate
   * the material (DMC colours standing in for seed beads).
   */
  paletteNote?: string;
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
  };
  /** How the shopping list groups and counts what to buy. */
  shopping: {
    group: 'threads' | 'drills' | 'beads' | 'seedBeads' | 'paints';
    /** Unit bought, or null when the craft isn't bought by count (paints). */
    unit: 'skein' | 'bag' | 'pack' | 'gram' | null;
    columnLabel: 'Skeins' | 'Drill bags' | 'Bead packs' | 'Grams' | null;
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
export type CraftView = 'block' | 'symbol' | 'diamond' | 'bead' | 'seed-bead' | 'paint-by-number';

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
    // Editing uses solid blocks (easiest to draw on); reading uses the
    // symbol chart (what you stitch from).
    cellAspect: 1,
    view: { edit: 'block', read: 'symbol' },
    boardGuides: false,
    partialStitches: true,
    converter: {
      defaultDither: 'none',
      allowsDither: true,
      placedPieceByPiece: false,
      paintRegions: false,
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
    cellAspect: 1,
    view: { edit: 'paint-by-number', read: 'paint-by-number' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: true,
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
    cellAspect: 1,
    view: { edit: 'diamond', read: 'diamond' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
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
    cellAspect: 1,
    view: { edit: 'bead', read: 'bead' },
    boardGuides: true,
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
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
    },
    shopping: { group: 'beads', unit: 'pack', columnLabel: 'Bead packs' },
  },
  bead_weaving: {
    type: 'bead_weaving',
    label: 'Bead weaving',
    shortLabel: 'Bead Weaving',
    cellNoun: 'Beads',
    sizing: 'seed-bead',
    cellAspect: DELICA_11.heightMm / DELICA_11.widthMm,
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
      'Closest colours (DMC shades): match each to the seed bead you have. Custom colour sets are on the way.',
    view: { edit: 'seed-bead', read: 'seed-bead' },
    boardGuides: false,
    partialStitches: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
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
    return profile.cellAspect === 1
      ? SQUARE_LATTICE
      : { offset: 'none', cellAspect: profile.cellAspect };
  }
  return {
    offset: chosen.offset,
    cellAspect: chosen.turned ? 1 / profile.cellAspect : profile.cellAspect,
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
