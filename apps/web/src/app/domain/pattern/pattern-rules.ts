import type { CraftChoice, CraftInstructions, CellNoun } from '@hobbygrid/color';
import {
  canvasMesh,
  craftBoard,
  craftChoices,
  craftLattice,
  craftProfile,
  craftStitch,
  CRAFT_PROFILES,
  gaugeFor,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBeadCatalogue,
  GROUT_COLOR_HEX,
  groutFraction,
  mosaicSettings,
  quiltSquareFor,
  seedBeadCellMm,
} from '@hobbygrid/color';
import type {
  BeadCatalogue,
  BeadStitch,
  BoardShape,
  CellLattice,
  GroutColor,
  KnitMethod,
  PatternMeta,
  PatternType,
  MosaicMaterial,
} from '@hobbygrid/types';
import {
  hasLatticeOutline,
  isOffsetLattice,
  PATTERN_TYPE_VALUES,
  pegboardSize,
} from '@hobbygrid/types';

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
  /**
   * Fuse beads after ironing (half-fused): each bead a rounded square merged
   * with its neighbours, small gaps where four meet, the hole nearly closed.
   */
  | 'fused'
  /** A soft, rounded tuft: a preview of a latch-hook rug's pile. */
  | 'pile'
  /** A seed bead seen from the side: a rounded rectangle, on its staggered lattice. */
  | 'seed-bead'
  /** A square mosaic tile with grout showing around it. */
  | 'tile'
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

/**
 * Pieces along one side of a mosaic's building section: a tile sheet, a
 * baseplate, a puzzle cube's face (#59). Sticky notes have none, so their
 * charts keep the usual 10-cell guides.
 */
export function sheetSideFor(
  meta: Pick<PatternMeta, 'tileSizeMm' | 'mosaicMaterial' | 'baseplateStuds'>,
): number {
  return mosaicSettings(meta).sectionSide ?? 10;
}

/**
 * Every how many cells the grid draws a bold guide line: at each pegboard's
 * edge for fuse beads and each tile sheet's edge for mosaics, so the chart
 * shows where one board or sheet ends; every 10 cells otherwise, the usual
 * counting aid.
 */
export function boldLineInterval(
  type: PatternType,
  meta: Pick<
    PatternMeta,
    'beadCatalogueId' | 'boardPegs' | 'tileSizeMm' | 'mosaicMaterial' | 'baseplateStuds'
  >,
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
  meta: Pick<
    PatternMeta,
    'beadCatalogueId' | 'boardPegs' | 'tileSizeMm' | 'mosaicMaterial' | 'baseplateStuds'
  >,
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
  meta: Pick<PatternMeta, 'tileSizeMm' | 'groutMm' | 'groutColor' | 'mosaicMaterial'>,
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
  meta: Pick<PatternMeta, 'tileSizeMm' | 'groutMm' | 'mosaicMaterial'>,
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

// Gauge and cell shape live in `@hobbygrid/color` so the chart PDF draws
// cells exactly as the canvas does.
export { cellAspectFor, gaugeFor } from '@hobbygrid/color';
export type { Gauge } from '@hobbygrid/color';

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

/**
 * How a pattern's cells are laid out: a square grid; for bead weaving the
 * peyote/brick lattice of its stitch, with the bead's shape; for fuse beads
 * on a hexagon or round pegboard, the board's hexagonal peg lattice.
 */
export function patternLattice(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch' | 'boardShape'> = {},
): CellLattice {
  return craftLattice(type, meta);
}

/** Whether a pattern's beads are staggered (peyote, brick, hex pegboard) rather than on a square grid. */
export function isStaggered(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch' | 'boardShape'> = {},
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

/** The pegboard shapes a craft can use (square, hexagon, round); empty for other crafts. */
export function boardShapeOptions(type: PatternType): { value: BoardShape; label: string }[] {
  const boards = craftProfile(type).boards;
  if (!boards) return [];
  return (Object.keys(boards.options) as BoardShape[]).map((value) => ({
    value,
    label: boards.options[value].label,
  }));
}

/** The pattern's pegboard shape, or null for crafts without pegboards. */
export function patternBoardShape(
  type: PatternType,
  meta: Pick<PatternMeta, 'boardShape'> = {},
): BoardShape | null {
  return craftBoard(type, meta.boardShape)?.id ?? null;
}

/** Whether the pattern fills one hexagon or round pegboard (rather than square boards). */
export function isShapedBoard(
  type: PatternType,
  meta: Pick<PatternMeta, 'boardShape'> = {},
): boolean {
  return hasLatticeOutline(patternLattice(type, meta));
}

/**
 * A new hexagon or round board's grid size for `pegsAcross` (the board's
 * default when omitted); null for square boards and other crafts.
 */
export function shapedBoardSize(
  type: PatternType,
  boardShape: BoardShape | undefined,
  pegsAcross?: number,
): { width: number; height: number } | null {
  const board = craftBoard(type, boardShape);
  if (!board?.outline) return null;
  return pegboardSize(board.outline, pegsAcross ?? board.defaultPegsAcross ?? 29);
}

/**
 * Shown wherever the palette's colours only stand in for the real material
 * (knitting and crochet yarn, seed beads, mosaic tiles, quilt fabric).
 */
export function paletteNote(type: PatternType): string | null {
  return craftProfile(type).paletteNote ?? null;
}

/**
 * The fused (ironed) view is offered for fuse beads on a square pegboard
 * only: shaped boards and every other craft have nothing to melt.
 */
export function offersFusedView(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch' | 'boardShape'> = {},
): boolean {
  return craftProfile(type).view.edit === 'bead' && !hasLatticeOutline(patternLattice(type, meta));
}

/**
 * The view modes worth offering: a staggered bead chart is drawn as beads
 * (or their symbols/numbers); square-grid crafts get every mode.
 */
export function renderModesFor(
  type: PatternType,
  meta: Pick<PatternMeta, 'beadStitch' | 'boardShape'> = {},
): readonly RenderMode[] | null {
  const lattice = patternLattice(type, meta);
  if (hasLatticeOutline(lattice)) return ['bead', 'symbol', 'number'];
  return isOffsetLattice(lattice) ? ['seed-bead', 'symbol', 'number'] : null;
}

/**
 * The physical unit a pattern is measured in: drill size (mm) for diamond,
 * bead size (mm, from the bead line) for fuse beads, stitches per 10 cm for
 * knitting (rows come from `gaugeFor`), canvas mesh (holes per inch) for
 * canvas crafts, a seed bead's width as charted (mm) for bead weaving, tile
 * size (mm, without grout) for mosaics, finished square (inches) for pixel
 * quilts, fabric count otherwise.
 */
export function physicalUnit(
  type: PatternType,
  meta: Pick<
    PatternMeta,
    | 'fabricCount'
    | 'drillSizeMm'
    | 'beadCatalogueId'
    | 'meshCount'
    | 'beadStitch'
    | 'tileSizeMm'
    | 'quiltSquareIn'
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

/**
 * Craft-specific choices for a new pattern: bead line and board, canvas mesh,
 * bead-weaving stitch, tile and grout, quilt square size.
 */
export interface CraftSizing {
  beadCatalogueId?: string;
  boardPegs?: number;
  meshCount?: number;
  beadStitch?: BeadStitch;
  tileSizeMm?: number;
  groutMm?: number;
  groutColor?: GroutColor;
  quiltSquareIn?: number;
  boardShape?: BoardShape;
  mosaicMaterial?: MosaicMaterial;
  baseplateStuds?: number;
}

/** The old name for CraftSizing (fuse beads came first). */
export type BeadSizing = CraftSizing;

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
  beads?: CraftSizing,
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
  | 'tileSizeMm'
  | 'groutMm'
  | 'groutColor'
  | 'quiltSquareIn'
  | 'boardShape'
  | 'mosaicMaterial'
  | 'baseplateStuds'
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
    case 'tile-size': {
      const settings = mosaicSettings(beads ?? {});
      return {
        tileSizeMm: settings.tileSizeMm,
        groutMm: settings.groutMm,
        groutColor: settings.groutColor,
        // Tiles are the default; only other materials are written down (#59).
        ...(settings.material !== 'tile' ? { mosaicMaterial: settings.material } : {}),
        ...(settings.material === 'brick' && settings.sectionSide
          ? { baseplateStuds: settings.sectionSide }
          : {}),
      };
    }
    case 'quilt-square':
      return { quiltSquareIn: quiltSquareFor(beads ?? {}) };
    case 'drill-size':
      return { drillSizeMm: sizing.drillSizeMm };
    case 'bead-line': {
      const meta = { beadCatalogueId: beads?.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID };
      const board = craftBoard(type, beads?.boardShape);
      if (board?.outline) {
        // pegs across the board; the grid is sized from it (shapedBoardSize)
        const across = beads?.boardPegs ?? board.defaultPegsAcross ?? boardPegsFor(meta);
        return { ...meta, boardPegs: across, boardShape: board.id };
      }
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
 * A single hexagon or round board (#42) is not tiled into square boards:
 * its chart PDF already has an actual-size page.
 */
export function printsBoardPages(
  type: PatternType,
  meta: Pick<PatternMeta, 'boardShape'> = {},
): boolean {
  // Mosaics (#40) also draw guides, at tile-sheet edges, but have no pegboards.
  return craftProfile(type).boardGuides === 'pegboard' && !isShapedBoard(type, meta);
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
