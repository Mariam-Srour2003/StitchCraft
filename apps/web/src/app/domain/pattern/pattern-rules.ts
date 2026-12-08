import type { CraftChoice, CraftInstructions, CellNoun } from '@hobbygrid/color';
import {
  canvasMesh,
  craftChoices,
  craftLattice,
  craftProfile,
  craftStitch,
  CRAFT_PROFILES,
  gaugeAspect,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBeadCatalogue,
  seedBeadCellMm,
} from '@hobbygrid/color';
import type {
  BeadCatalogue,
  BeadStitch,
  CellLattice,
  KnitMethod,
  PatternMeta,
  PatternType,
} from '@hobbygrid/types';
import { isOffsetLattice, PATTERN_TYPE_VALUES } from '@hobbygrid/types';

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
  /** A seed bead seen from the side: a rounded rectangle, on its staggered lattice. */
  | 'seed-bead'
  /** White canvas, outlined regions, one number per region - like a real paint-by-number board. */
  | 'paint-by-number'
  /** A filet crochet chart: painted cells are solid filled blocks, empty cells open mesh. */
  | 'filet';

export const PATTERN_TYPE_LABELS: Record<PatternType, string> = Object.fromEntries(
  PATTERN_TYPE_VALUES.map((type) => [type, CRAFT_PROFILES[type].label]),
) as Record<PatternType, string>;

export const PATTERN_TYPES: readonly PatternType[] = PATTERN_TYPE_VALUES;

/** Crafts as screens offer them: crochet once, with its styles (C2C, tapestry, filet) under it. */
export const CRAFT_CHOICES: readonly CraftChoice[] = craftChoices(PATTERN_TYPE_VALUES);

/** The craft choice (family) a pattern type belongs to. */
export function craftChoiceFor(type: PatternType): CraftChoice {
  return CRAFT_CHOICES.find((c) => c.types.includes(type)) ?? CRAFT_CHOICES[0];
}

/** The style's name within its family ("Tapestry"), or null for single-style crafts. */
export function styleLabel(type: PatternType): string | null {
  return craftProfile(type).family?.styleLabel ?? null;
}

/** What a single cell is called, for counts in legends and stats. */
export function cellNoun(type: PatternType): CellNoun {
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
): { maxFloat: number | null; maxColorsPerRow: number } | null {
  return craftProfile(type).colorworkChecks;
}

/** Whether the viewer and chart PDF spell this craft's chart out in words. */
export function hasRowInstructions(type: PatternType): boolean {
  return craftProfile(type).instructions !== null;
}

/** How this craft's written instructions are laid out, or null. */
export function instructionsSpec(type: PatternType): CraftInstructions | null {
  return craftProfile(type).instructions;
}

/** Whether the craft can be worked in the round as well as flat (knitting, tapestry crochet). */
export function worksInRounds(type: PatternType): boolean {
  return craftProfile(type).instructions?.rounds ?? false;
}

/** Labels for a gauge-sized craft's two gauge numbers ("Tiles across per 10 cm"), or null. */
export function gaugeLabels(type: PatternType): {
  stitches: string;
  rows: string;
  short: string;
  hint: string;
} | null {
  return craftProfile(type).gaugeLabels;
}

/** Most colours this craft can use (filet: one thread), or null for no limit. */
export function colorLimit(type: PatternType): number | null {
  return craftProfile(type).colorLimit;
}

function positiveOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * How a pattern's cells are laid out: a square grid, or for bead weaving the
 * peyote/brick lattice of its stitch, with the bead's shape.
 */
export function patternLattice(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch'> = {},
): CellLattice {
  return craftLattice(type, meta.beadStitch);
}

/** Whether a pattern's beads are staggered (peyote or brick) rather than on a square grid. */
export function isStaggered(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch'> = {},
): boolean {
  return isOffsetLattice(patternLattice(type, meta));
}

/** The stitches a craft can be worked in (peyote, brick); empty for square-grid crafts. */
export function stitchOptions(type: PatternType): { value: BeadStitch; label: string }[] {
  const stitches = craftProfile(type).stitches;
  if (!stitches) return [];
  return (Object.keys(stitches.options) as BeadStitch[]).map((value) => ({
    value,
    label: stitches.options[value].label,
  }));
}

/** The pattern's stitch id, or null for square-grid crafts. */
export function patternStitch(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch'> = {},
): BeadStitch | null {
  return craftStitch(type, meta.beadStitch)?.id ?? null;
}

/**
 * Shown wherever the palette's colours only stand in for the real material
 * (knitting yarn, seed beads).
 */
export function paletteNote(type: PatternType): string | null {
  return craftProfile(type).paletteNote ?? null;
}

/**
 * The view modes worth offering: a staggered bead chart is drawn as beads
 * (or their symbols/numbers); square-grid crafts get every mode.
 */
export function renderModesFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch'> = {},
): readonly RenderMode[] | null {
  return isStaggered(type, meta) ? ['seed-bead', 'symbol', 'number'] : null;
}

/**
 * The physical unit a pattern is measured in: drill size (mm) for diamond,
 * bead size (mm, from the bead line) for fuse beads, stitches per 10 cm for
 * knitting (rows come from `gaugeFor`), canvas mesh (holes per inch) for
 * canvas crafts, a seed bead's width as charted (mm) for bead weaving,
 * fabric count otherwise.
 */
export function physicalUnit(
  type: PatternType,
  meta: Pick<
    PatternMeta,
    'fabricCount' | 'drillSizeMm' | 'beadCatalogueId' | 'meshCount' | 'beadStitch'
  > &
    Partial<Pick<PatternMeta, 'stitchGauge' | 'rowGauge'>>,
  defaults: SizingDefaults,
): number {
  switch (craftProfile(type).sizing) {
    case 'gauge':
      return gaugeFor(type, meta)?.stitches ?? 0;
    case 'canvas-mesh':
      return canvasMesh(type, meta.meshCount) ?? defaults.fabricCount;
    case 'seed-bead':
      return seedBeadCellMm(type, meta.beadStitch)?.width ?? 1;
    case 'drill-size':
      return meta.drillSizeMm ?? defaults.drillSizeMm;
    case 'bead-line':
      return beadCatalogueFor(meta).beadSizeMm;
    case 'fabric-count':
      return meta.fabricCount ?? defaults.fabricCount;
  }
}

/** Fuse-bead choices (the mesh for canvas crafts, the stitch for bead weaving) for a new pattern. */
export interface BeadSizing {
  beadCatalogueId?: string;
  boardPegs?: number;
  meshCount?: number;
  beadStitch?: BeadStitch;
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
  | 'beadStitch'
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
        // C2C and filet are always worked flat.
        knitMethod: worksInRounds(type) ? (knit?.knitMethod ?? 'flat') : 'flat',
      };
    }
    case 'canvas-mesh':
      return { meshCount: canvasMesh(type, beads?.meshCount) ?? undefined };
    case 'seed-bead':
      return { beadStitch: craftStitch(type, beads?.beadStitch)?.id };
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
