import {
  craftLattice,
  craftProfile,
  craftStitch,
  CRAFT_PROFILES,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBeadCatalogue,
  seedBeadCellMm,
} from '@hobbygrid/color';
import type {
  BeadCatalogue,
  BeadStitch,
  CellLattice,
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
  /** A seed bead seen from the side: a rounded rectangle, on its staggered lattice. */
  | 'seed-bead'
  /** White canvas, outlined regions, one number per region - like a real paint-by-number board. */
  | 'paint-by-number';

export const PATTERN_TYPE_LABELS: Record<PatternType, string> = Object.fromEntries(
  PATTERN_TYPE_VALUES.map((type) => [type, CRAFT_PROFILES[type].label]),
) as Record<PatternType, string>;

export const PATTERN_TYPES: readonly PatternType[] = PATTERN_TYPE_VALUES;

/** What a single cell is called, for counts in legends and stats. */
export function cellNoun(type: PatternType): 'Drills' | 'Stitches' | 'Beads' {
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

/** Shown wherever the palette's colours only stand in for the real material. */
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
 * bead size (mm, from the bead line) for fuse beads, a seed bead's width as
 * charted (mm) for bead weaving, fabric count otherwise.
 */
export function physicalUnit(
  type: PatternType,
  meta: Pick<PatternMeta, 'fabricCount' | 'drillSizeMm' | 'beadCatalogueId' | 'beadStitch'>,
  defaults: SizingDefaults,
): number {
  switch (craftProfile(type).sizing) {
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

/** Fuse-bead (and bead-weaving) choices for a new pattern. */
export interface BeadSizing {
  beadCatalogueId?: string;
  boardPegs?: number;
  beadStitch?: BeadStitch;
}

/** The sizing fields a new pattern of this type should carry in its meta. */
export function sizingMeta(
  type: PatternType,
  sizing: SizingDefaults,
  beads?: BeadSizing,
): Pick<
  PatternMeta,
  'fabricCount' | 'drillSizeMm' | 'beadCatalogueId' | 'boardPegs' | 'beadStitch'
> {
  switch (craftProfile(type).sizing) {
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

/** Whether a pattern of this type can have half and quarter stitches. */
export function hasPartialStitches(type: PatternType): boolean {
  return craftProfile(type).partialStitches;
}

/** Whether a pattern of this type is painted in regions (paint by number). */
export function paintsRegions(type: PatternType): boolean {
  return craftProfile(type).converter.paintRegions;
}
