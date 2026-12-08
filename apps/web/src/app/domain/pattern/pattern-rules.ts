import {
  canvasMesh,
  type CraftProfile,
  craftProfile,
  CRAFT_PROFILES,
  gaugeAspect,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBeadCatalogue,
} from '@hobbygrid/color';
import type { BeadCatalogue, KnitMethod, PatternMeta, PatternType } from '@hobbygrid/types';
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
  /** A soft, rounded tuft: a preview of a latch-hook rug's pile. */
  | 'pile'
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

/**
 * Every how many cells the grid draws a bold guide line: at each pegboard's
 * edge for fuse beads, so the chart shows where one board ends; every 10
 * cells otherwise, the usual counting aid.
 */
export function boldLineInterval(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadCatalogueId' | 'boardPegs'>,
): number {
  return craftProfile(type).boardGuides ? boardPegsFor(meta) : 10;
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

/** Stitches and rows per 10 cm. */
export interface Gauge {
  stitches: number;
  rows: number;
}

/**
 * A gauge-sized pattern's gauge (its own, else the craft's default); null
 * for crafts not sized by gauge.
 */
export function gaugeFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'stitchGauge' | 'rowGauge'>,
): Gauge | null {
  const fallback = craftProfile(type).defaultGauge;
  if (!fallback) return null;
  return {
    stitches: positiveOr(meta.stitchGauge, fallback.stitches),
    rows: positiveOr(meta.rowGauge, fallback.rows),
  };
}

/**
 * One cell's width / height as drawn: 1 for square-celled crafts; for a
 * craft with non-square cells, from the pattern's gauge (rows over
 * stitches per 10 cm), falling back to the craft's default.
 */
export function cellAspectFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'stitchGauge' | 'rowGauge'>,
): number {
  const profile = craftProfile(type);
  if (profile.cellAspect === 1) return 1;
  const gauge = gaugeFor(type, meta);
  return gauge ? gaugeAspect(gauge.stitches, gauge.rows) : profile.cellAspect;
}

/**
 * Rows a photo needs so the finished piece isn't stretched: the photo's
 * height in stitch widths, divided by how much shorter a row is than a
 * stitch is wide. With square cells this is just width / photo aspect.
 */
export function rowsForWidth(width: number, photoAspect: number, cellAspect: number): number {
  return (width * cellAspect) / photoAspect;
}

/** The inverse of `rowsForWidth`: stitches across for a number of rows. */
export function widthForRows(rows: number, photoAspect: number, cellAspect: number): number {
  return (rows * photoAspect) / cellAspect;
}

/** Stranded colourwork checks for this craft (float limit, colours per row), or null. */
export function colorworkChecks(
  type: PatternType,
): { maxFloat: number; maxColorsPerRow: number } | null {
  return craftProfile(type).colorworkChecks;
}

/** Whether the viewer and chart PDF spell this craft's chart out row by row. */
export function hasRowInstructions(type: PatternType): boolean {
  return craftProfile(type).rowInstructions;
}

/** Shown next to colour pickers when the palette is only a colour reference (knitting). */
export function paletteNote(type: PatternType): string | null {
  return craftProfile(type).paletteNote;
}

function positiveOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * The physical unit a pattern is measured in: drill size (mm) for diamond,
 * bead size (mm, from the bead line) for fuse beads, stitches per 10 cm for
 * knitting (rows come from `gaugeFor`), fabric count otherwise.
 */
export function physicalUnit(
  type: PatternType,
  meta: Pick<PatternMeta, 'fabricCount' | 'drillSizeMm' | 'beadCatalogueId' | 'meshCount'> &
    Partial<Pick<PatternMeta, 'stitchGauge' | 'rowGauge'>>,
  defaults: SizingDefaults,
): number {
  switch (craftProfile(type).sizing) {
    case 'gauge':
      return gaugeFor(type, meta)?.stitches ?? 0;
    case 'canvas-mesh':
      return canvasMesh(type, meta.meshCount) ?? defaults.fabricCount;
    case 'drill-size':
      return meta.drillSizeMm ?? defaults.drillSizeMm;
    case 'bead-line':
      return beadCatalogueFor(meta).beadSizeMm;
    case 'fabric-count':
      return meta.fabricCount ?? defaults.fabricCount;
  }
}

/** Fuse-bead choices (and, for canvas crafts, the mesh) for a new pattern. */
export interface BeadSizing {
  beadCatalogueId?: string;
  boardPegs?: number;
  meshCount?: number;
}

/** Knitting choices for a new pattern. */
export interface KnitSizing {
  stitchGauge?: number;
  rowGauge?: number;
  knitMethod?: KnitMethod;
}

/** The sizing fields a new pattern of this type should carry in its meta. */
export function sizingMeta(
  type: PatternType,
  sizing: SizingDefaults,
  beads?: BeadSizing,
  knit?: KnitSizing,
): Pick<
  PatternMeta,
  | 'fabricCount'
  | 'drillSizeMm'
  | 'beadCatalogueId'
  | 'boardPegs'
  | 'meshCount'
  | 'stitchGauge'
  | 'rowGauge'
  | 'knitMethod'
> {
  switch (craftProfile(type).sizing) {
    case 'gauge': {
      const gauge = gaugeFor(type, { stitchGauge: knit?.stitchGauge, rowGauge: knit?.rowGauge });
      return {
        stitchGauge: gauge?.stitches,
        rowGauge: gauge?.rows,
        knitMethod: knit?.knitMethod ?? 'flat',
      };
    }
    case 'canvas-mesh':
      return { meshCount: canvasMesh(type, beads?.meshCount) ?? undefined };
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

/** Whether a pattern of this type uses fuse beads (bead line, boards, bead colours). */
export function usesBeads(type: PatternType): boolean {
  return craftProfile(type).palette === 'beads';
}

/** Canvas meshes (holes per inch) to offer for a craft; empty for crafts not sized by canvas. */
export function canvasMeshOptions(type: PatternType): readonly number[] {
  return craftProfile(type).canvas?.meshes ?? [];
}

/** Whether a pattern of this type can have half and quarter stitches. */
export function hasPartialStitches(type: PatternType): boolean {
  return craftProfile(type).partialStitches;
}

/** Whether a pattern of this type is painted in regions (paint by number). */
export function paintsRegions(type: PatternType): boolean {
  return craftProfile(type).converter.paintRegions;
}

/**
 * Whether a pattern of this type offers the mirrored view (fuse beads, which
 * are ironed from the back or placed face-down).
 */
export function hasMirrorView(type: PatternType): boolean {
  return craftProfile(type).mirrorView;
}

/**
 * Whether a pattern of this type can be printed as one real-size page per
 * pegboard (fuse beads): crafts that show board guides are built on boards.
 */
export function printsBoardPages(type: PatternType): boolean {
  return craftProfile(type).boardGuides;
}

/**
 * Whether lone stitches ("confetti") cost extra in this craft: true when
 * each one means a thread change (cross-stitch, paint by number), false
 * for crafts placed piece by piece (drills, beads), where a lone colour
 * costs no more than any other piece.
 */
export function countsConfetti(type: PatternType): boolean {
  return !craftProfile(type).converter.placedPieceByPiece;
}
