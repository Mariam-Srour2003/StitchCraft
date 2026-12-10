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
   * by the drill's size in mm, or by the bead line's bead size in mm.
   */
  sizing: 'fabric-count' | 'drill-size' | 'bead-line';
  /** Which colours conversion matches against. */
  palette: 'dmc' | 'beads';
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
    group: 'threads' | 'drills' | 'beads' | 'paints';
    /** Unit bought, or null when the craft isn't bought by count (paints). */
    unit: 'skein' | 'bag' | 'pack' | null;
    columnLabel: 'Skeins' | 'Drill bags' | 'Bead packs' | null;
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
    // Editing uses solid blocks (easiest to draw on); reading uses the
    // symbol chart (what you stitch from).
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
    sizing: 'fabric-count',
    palette: 'dmc',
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
    sizing: 'bead-line',
    palette: 'beads',
    view: { edit: 'bead', read: 'bead' },
    boardGuides: true,
    partialStitches: false,
    converter: {
      defaultDither: 'light',
      allowsDither: true,
      placedPieceByPiece: true,
      paintRegions: false,
    },
    shopping: { group: 'beads', unit: 'pack', columnLabel: 'Bead packs' },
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
};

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
