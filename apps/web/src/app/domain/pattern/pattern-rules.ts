import {
  craftProfile,
  CRAFT_PROFILES,
  type CraftProfile,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBeadCatalogue,
  GROUT_COLOR_HEX,
  groutFraction,
  mosaicSettings,
  quiltSquareFor,
  tilesPerSheetSide,
} from '@hobbygrid/color';
import type { BeadCatalogue, GroutColor, PatternMeta, PatternType } from '@hobbygrid/types';
import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

/**
 * Per-pattern-type rules for the web app. The facts about each craft live in
 * its craft profile (`@hobbygrid/color`, crafts/craft-profiles.ts); these
 * helpers combine a profile with a pattern's own settings, so screens never
 * compare pattern types inline.
 */

/** How a grid is drawn. */
export type RenderMode =
  | 'x-stitch'
  | 'block'
  | 'symbol'
  | 'number'
  | 'diamond'
  /** A round fuse bead with its centre hole, as placed on a pegboard. */
  | 'bead'
  /** A square mosaic tile with grout showing around it. */
  | 'tile'
  /** White canvas, outlined regions, one number per region - like a real paint-by-number board. */
  | 'paint-by-number';

export const PATTERN_TYPE_LABELS: Record<PatternType, string> = Object.fromEntries(
  PATTERN_TYPE_VALUES.map((type) => [type, CRAFT_PROFILES[type].label]),
) as Record<PatternType, string>;

export const PATTERN_TYPES: readonly PatternType[] = PATTERN_TYPE_VALUES;

/** What a single cell is called, for counts in legends and stats. */
export function cellNoun(type: PatternType): CraftProfile['cellNoun'] {
  return craftProfile(type).cellNoun;
}

/** The colour legend's heading: "Floss legend", "Tile legend", "Fabric legend"... */
export function legendTitle(type: PatternType): string {
  return craftProfile(type).legendTitle;
}

/** Whether an "hours left at your pace" estimate applies (see `CraftProfile.paceEstimate`). */
export function hasPaceEstimate(type: PatternType): boolean {
  return craftProfile(type).paceEstimate;
}

/** The bead line a fuse-bead pattern uses (Perler when it doesn't say). */
export function beadCatalogueFor(meta: Pick<PatternMeta, 'beadCatalogueId'>): BeadCatalogue {
  const catalogue =
    findBeadCatalogue(meta.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  if (!catalogue) throw new Error('The default bead catalogue is missing');
  return catalogue;
}

/** Pegs along one side of a fuse-bead pattern's pegboard. */
export function boardPegsFor(meta: Pick<PatternMeta, 'beadCatalogueId' | 'boardPegs'>): number {
  return meta.boardPegs ?? defaultBoardPegs(beadCatalogueFor(meta).beadSizeMm);
}

/** Tiles along one side of a mosaic pattern's tile sheet. */
export function sheetSideFor(meta: Pick<PatternMeta, 'tileSizeMm'>): number {
  return tilesPerSheetSide(mosaicSettings(meta).tileSizeMm);
}

/**
 * Every how many cells the grid draws a bold guide line: at each pegboard's
 * edge for fuse beads and each tile sheet's edge for mosaics, so the chart
 * shows where one board or sheet ends; every 10 cells otherwise, the usual
 * counting aid.
 */
export function boldLineInterval(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadCatalogueId' | 'boardPegs' | 'tileSizeMm'>,
): number {
  switch (craftProfile(type).boardGuides) {
    case 'pegboard':
      return boardPegsFor(meta);
    case 'tile-sheet':
      return sheetSideFor(meta);
    default:
      return 10;
  }
}

/**
 * Cells per board or sheet side, for "2 x 2 boards" readouts: pegs for fuse
 * beads, tiles per sheet for mosaics, null for crafts without boards.
 */
export function boardSideFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadCatalogueId' | 'boardPegs' | 'tileSizeMm'>,
): number | null {
  return craftProfile(type).boardGuides ? boldLineInterval(type, meta) : null;
}

/** How the tile view draws a mosaic: grout colour and the grout's share of a cell. */
export interface TileStyle {
  groutColor: string;
  groutFraction: number;
}

/**
 * Tile view settings for a mosaic (its grout gap; the grout colour can be
 * overridden by the viewer's choice). Null for crafts not sized by tile.
 */
export function tileStyleFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'tileSizeMm' | 'groutMm' | 'groutColor'>,
  groutColor?: GroutColor,
): TileStyle | null {
  if (craftProfile(type).sizing !== 'tile-size') return null;
  const settings = mosaicSettings(meta);
  return {
    groutColor: GROUT_COLOR_HEX[groutColor ?? settings.groutColor],
    groutFraction: groutFraction(settings.tileSizeMm, settings.groutMm),
  };
}

/** Grout gap in mm for the size readout (0 for crafts without grout). */
export function groutMmFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'tileSizeMm' | 'groutMm'>,
): number {
  return craftProfile(type).sizing === 'tile-size' ? mosaicSettings(meta).groutMm : 0;
}

/**
 * The view a pattern opens in. Editing cross-stitch uses solid blocks
 * (easiest to draw on); reading it uses the symbol chart (what you stitch
 * from). Diamond and paint-by-number have one natural view either way.
 */
export function defaultRenderMode(type: PatternType, purpose: 'edit' | 'read'): RenderMode {
  return craftProfile(type).view[purpose];
}

export interface SizingDefaults {
  fabricCount: number;
  drillSizeMm: number;
}

/**
 * The physical unit a pattern is measured in: drill size (mm) for diamond,
 * bead size (mm, from the bead line) for fuse beads, tile size (mm, without
 * grout) for mosaics, finished square (inches) for pixel quilts, fabric
 * count otherwise.
 */
export function physicalUnit(
  type: PatternType,
  meta: Pick<
    PatternMeta,
    'fabricCount' | 'drillSizeMm' | 'beadCatalogueId' | 'tileSizeMm' | 'quiltSquareIn'
  >,
  defaults: SizingDefaults,
): number {
  switch (craftProfile(type).sizing) {
    case 'tile-size':
      return mosaicSettings(meta).tileSizeMm;
    case 'quilt-square':
      return quiltSquareFor(meta);
    case 'drill-size':
      return meta.drillSizeMm ?? defaults.drillSizeMm;
    case 'bead-line':
      return beadCatalogueFor(meta).beadSizeMm;
    case 'fabric-count':
      return meta.fabricCount ?? defaults.fabricCount;
  }
}

/** Craft-specific choices for a new pattern: bead line and board, tile and grout, square size. */
export interface CraftSizing {
  beadCatalogueId?: string;
  boardPegs?: number;
  tileSizeMm?: number;
  groutMm?: number;
  groutColor?: GroutColor;
  quiltSquareIn?: number;
}

/** The sizing fields a new pattern of this type should carry in its meta. */
export function sizingMeta(
  type: PatternType,
  sizing: SizingDefaults,
  beads?: CraftSizing,
): Pick<
  PatternMeta,
  | 'fabricCount'
  | 'drillSizeMm'
  | 'beadCatalogueId'
  | 'boardPegs'
  | 'tileSizeMm'
  | 'groutMm'
  | 'groutColor'
  | 'quiltSquareIn'
> {
  switch (craftProfile(type).sizing) {
    case 'tile-size':
      return mosaicSettings(beads ?? {});
    case 'quilt-square':
      return { quiltSquareIn: quiltSquareFor(beads ?? {}) };
    case 'drill-size':
      return { drillSizeMm: sizing.drillSizeMm };
    case 'bead-line': {
      const meta = { beadCatalogueId: beads?.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID };
      return { ...meta, boardPegs: beads?.boardPegs ?? boardPegsFor(meta) };
    }
    case 'fabric-count':
      return { fabricCount: sizing.fabricCount };
  }
}

/** The note on what the colours stand for, when they're only a reference (mosaics, quilts). */
export function paletteNote(type: PatternType): string | null {
  return craftProfile(type).paletteNote ?? null;
}

/** Whether a pattern of this type uses fuse beads (bead line, boards, bead colours). */
export function usesBeads(type: PatternType): boolean {
  return craftProfile(type).palette === 'beads';
}

/** Whether a pattern of this type can have half and quarter stitches. */
export function hasPartialStitches(type: PatternType): boolean {
  return craftProfile(type).partialStitches;
}

/** Whether a pattern of this type is painted in regions (paint by number). */
export function paintsRegions(type: PatternType): boolean {
  return craftProfile(type).converter.paintRegions;
}
