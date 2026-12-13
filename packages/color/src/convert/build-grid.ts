import { beadColorsForConversion, DEFAULT_BEAD_CATALOGUE_ID, findBeadCatalogue } from '../beads';
import { planRareColorMerge } from '../cleanup/merge-rare-colors';
import { craftProfile } from '../crafts/craft-profiles';
import { mosaicMaterialColors } from '../crafts/mosaic-materials';
import { ditherToPalette } from '../dither/error-diffusion';
import { twoLevelRows } from '../crochet/crochet';
import { DMC_COLORS, findDmcByCode } from '../dmc';
import { createNearestColorMatcher } from '../match/nearest-color-index';
import { nearestDmc } from '../match/nearest-dmc';
import { fillPalette, labHistogram } from '../palette/fill-palette';
import { kMeansQuantize } from '../quantize/k-means';
import { srgbToLab } from '../space/srgb-lab';
import { assignSymbols } from '../symbols/symbol-assign';
import type {
  CellLattice,
  DitherMode,
  DmcColor,
  EncodedRow,
  MosaicMaterial,
  PaletteEntry,
  PatternType,
  RelativeBox,
  Rgb,
} from '@hobbygrid/types';
import {
  countDecodedCells,
  EMPTY_CELL,
  encodeRow,
  latticeMask,
  mergeSmallRegions,
  remapCells,
  removeStrayStitches,
} from '@hobbygrid/types';

import { type SubjectWeighting, subjectWeights } from './subject-weights';

export interface BuildGridOptions {
  /**
   * Tidy the result the way a stitcher would by hand: recolour lone
   * "confetti" stitches, then fold colours used for only a handful of
   * stitches into their closest common colour.
   */
  cleanup?: boolean;
  /**
   * With cleanup, also repaint areas smaller than this many cells into a
   * neighbour - paint by number needs areas big enough to paint.
   */
  minRegionSize?: number;
  /** Colour blending (error diffusion) when mapping pixels to threads. */
  dither?: DitherMode;
  /** Colours to match against: DMC thread by default, or a bead line's colours. */
  catalogue?: readonly DmcColor[];
  /**
   * Two-level conversion (filet crochet): cut the brightness at `cutoff`
   * (Otsu's method when unset) into filled blocks in `thread` and open mesh.
   * Replaces colour choice; `colorCount`, `dither` and `catalogue` are ignored.
   */
  twoLevel?: { thread: DmcColor; cutoff?: number };
  /**
   * The lattice the pixels were sampled on (#42). Staggered lattices
   * (peyote, brick, hexagon/round pegboards) blend and clean up with the 6
   * beads each bead touches; on a shaped pegboard the cells outside the
   * board stay empty and their pixels don't take part in choosing colours.
   * A square grid when absent.
   */
  lattice?: CellLattice;
  /**
   * One entry per pixel, non-zero where the image is transparent (see
   * stitchPixels). Those pixels become empty cells: they take no part in
   * choosing colours, blending never crosses them, and cleanup leaves them
   * empty.
   */
  transparent?: Uint8Array | null;
  /**
   * Subject weighting: boxes (relative to the image, e.g. detected faces)
   * whose colours count for more when the palette is chosen, so a face gets
   * more of the threads and a plain background fewer. Pixels are still each
   * mapped to their nearest chosen thread. Empty or absent: no weighting.
   */
  subjects?: readonly RelativeBox[];
  /** How strongly `subjects` count; SUBJECT_WEIGHTING by default (the benchmark tunes it). */
  subjectWeighting?: SubjectWeighting;
}

/** Share of each stitch's colour miss passed on to its neighbours, per mode. */
export const DITHER_STRENGTH: Record<DitherMode, number> = { none: 0, light: 0.5, full: 1 };

/**
 * The colours a conversion matches against: the user's own colour set when
 * one is given (already resolved to colours, see `colorSetCatalogue`) and
 * the craft allows it; otherwise the chosen bead line's opaque beads for
 * fuse beads (Perler when none is named), DMC thread for the rest.
 */
export function conversionCatalogue(
  targetType: PatternType | undefined,
  beadCatalogueId: string | undefined,
  colorSet?: readonly DmcColor[],
  mosaicMaterial?: MosaicMaterial,
): readonly DmcColor[] {
  if (
    colorSet &&
    colorSet.length > 0 &&
    (!targetType || craftProfile(targetType).allowsCustomColors)
  ) {
    return colorSet;
  }
  // Bricks, puzzle cubes and sticky notes only come in their own colours (#59).
  if (targetType && craftProfile(targetType).sizing === 'tile-size') {
    const fixed = mosaicMaterialColors(mosaicMaterial);
    if (fixed) return fixed;
  }
  if (!targetType || craftProfile(targetType).palette !== 'beads') return DMC_COLORS;
  const catalogue =
    findBeadCatalogue(beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  if (!catalogue) throw new Error('The default bead catalogue is missing');
  return beadColorsForConversion(catalogue);
}

/**
 * Paint by number needs solid areas to paint, so it never blends colours;
 * nor does pixel art, whose every pixel is placed on purpose.
 */
export function effectiveDither(
  targetType: PatternType | undefined,
  dither: DitherMode | undefined,
  pixelArt = false,
): DitherMode {
  if (pixelArt) return 'none';
  if (targetType && !craftProfile(targetType).converter.allowsDither) return 'none';
  return dither ?? 'none';
}

/** Cleanup would "tidy" pixel art's deliberate single pixels, so it is off there. */
export function effectiveCleanup(cleanup: boolean | undefined, pixelArt = false): boolean {
  return !pixelArt && !!cleanup;
}

/**
 * Whether a conversion focuses colours on faces (subject weighting): as
 * asked, else the craft's default - on for all but paint by number. (It only
 * changes anything when a face is found.)
 */
export function usesSubjectWeighting(
  targetType: PatternType | undefined,
  requested: boolean | undefined,
): boolean {
  if (requested !== undefined) return requested;
  return !targetType || craftProfile(targetType).converter.focusFacesByDefault;
}

/** Two-level options for a craft converted that way (filet), else undefined. */
export function twoLevelOptions(
  targetType: PatternType | undefined,
  cutoff: number | undefined,
): BuildGridOptions['twoLevel'] {
  const spec = targetType ? craftProfile(targetType).converter.twoLevel : null;
  if (!spec) return undefined;
  const thread = findDmcByCode(spec.threadCode);
  if (!thread) throw new Error(`Thread ${spec.threadCode} is missing from the DMC catalogue`);
  return { thread, cutoff };
}

/** The converter settings that decide how pixels become a pattern. */
export interface ConversionSettings {
  targetType?: PatternType;
  cleanup?: boolean;
  dither?: DitherMode;
  /** Fuse beads only: the bead line to match colours against. */
  beadCatalogueId?: string;
  /** Pixel art: blending and cleanup are forced off. */
  pixelArt?: boolean;
  /** The user's own colour set, resolved to colours; used when the craft allows it. */
  colorSet?: readonly DmcColor[];
  /** Two-level crafts (filet crochet): brightness cut-off 0-255; unset = automatic (Otsu). */
  filetThreshold?: number;
  /** Mosaics only: what the pieces are; bricks, cubes and sticky notes have fixed colours. */
  mosaicMaterial?: MosaicMaterial;
}

/**
 * Turns converter settings into buildGridFromPixels options, the craft's
 * rules applied (no blending for paint by number, bead colours for fuse
 * beads, paint areas big enough to paint). `patternCells` is the size of the
 * real pattern; when the grid being built is a smaller stand-in (a preview),
 * pass its size as `gridCells` and the area threshold shrinks with it.
 */
export function conversionOptions(
  settings: ConversionSettings,
  patternCells: number,
  gridCells = patternCells,
): BuildGridOptions {
  // Paint by number keeps paintable areas, latch hook clears small specks
  // (cleanupMinRegionSize); a smaller stand-in grid scales the area with it.
  const patternMinRegion = cleanupMinRegionSize(settings.targetType, patternCells);
  const minRegionSize =
    patternMinRegion === undefined || gridCells >= patternCells
      ? patternMinRegion
      : Math.max(2, Math.round((patternMinRegion * gridCells) / patternCells));
  return {
    cleanup: effectiveCleanup(settings.cleanup, settings.pixelArt),
    dither: effectiveDither(settings.targetType, settings.dither, settings.pixelArt),
    catalogue: conversionCatalogue(
      settings.targetType,
      settings.beadCatalogueId,
      settings.colorSet,
      settings.mosaicMaterial,
    ),
    minRegionSize,
    twoLevel: twoLevelOptions(settings.targetType, settings.filetThreshold),
  };
}

export interface CleanupReport {
  strayStitchesRemoved: number;
  colorsMerged: number;
  /** Paint by number only: tiny areas repainted into a neighbour. */
  regionsMerged?: number;
}

export interface BuildGridResult {
  palette: PaletteEntry[];
  grid: EncodedRow[];
  /** Present when cleanup ran. */
  cleanup?: CleanupReport;
}

/**
 * A colour needs at least this share of the pattern (and at least
 * MIN_CELLS_FLOOR stitches) to keep its own thread during cleanup.
 */
const RARE_COLOR_SHARE = 0.002;
const MIN_CELLS_FLOOR = 4;

export function minCellsPerColor(cellCount: number): number {
  return Math.max(MIN_CELLS_FLOOR, Math.round(cellCount * RARE_COLOR_SHARE));
}

/**
 * Smallest paint-by-number area worth keeping: 4 cells on patterns up to
 * 100x100, growing with size so a big canvas isn't mostly tiny areas.
 */
export function minPaintAreaCells(cellCount: number): number {
  return Math.max(4, Math.round(cellCount / 2500));
}

/**
 * Smallest area cleanup keeps for a craft, or undefined when cleanup only
 * removes lone cells: paint by number keeps paintable areas, and crafts
 * with a `cleanupMinRegion` (latch hook) clear specks smaller than that.
 */
export function cleanupMinRegionSize(
  targetType: PatternType | undefined,
  cellCount: number,
): number | undefined {
  if (!targetType) return undefined;
  const { paintRegions, cleanupMinRegion } = craftProfile(targetType).converter;
  if (paintRegions) return minPaintAreaCells(cellCount);
  return cleanupMinRegion;
}

/**
 * Picks up to `colorCount` DMC threads for these pixels: k-means finds the
 * image's main colours, each snaps to its nearest thread, and when two snap
 * to the same thread the palette is topped back up with the threads that
 * reduce the colour error most (fillPalette). `pixelWeights` (subject
 * weighting) makes some pixels count for more in both steps. Before the top-up, asking for
 * 30 colours delivered about 22 on photos. Fewer come back only when more
 * would not change the picture, e.g. a six-colour logo - or when the
 * catalogue is a user's colour set smaller than the count asked for, which
 * delivers what the set has.
 */
export function chooseThreads(
  pixels: readonly Rgb[],
  requestedCount: number,
  catalogue: readonly DmcColor[] = DMC_COLORS,
  pixelWeights?: ArrayLike<number>,
): DmcColor[] {
  const colorCount = Math.min(requestedCount, catalogue.length);
  const snapped: DmcColor[] = [];
  for (const centre of kMeansQuantize(pixels, colorCount, { pixelWeights })) {
    const thread = nearestDmc(centre, catalogue).color;
    if (!snapped.includes(thread)) snapped.push(thread);
  }
  if (snapped.length >= colorCount) return snapped;
  return fillPalette(
    labHistogram(pixels, srgbToLab, undefined, pixelWeights),
    snapped,
    catalogue,
    colorCount,
  );
}

/**
 * The deterministic core of image conversion: choose threads (quantize ->
 * DMC-match -> dedupe -> top up) -> map pixels to threads (optionally
 * blended) ->
 * (cleanup) -> assign symbols -> build the grid. Pure (no
 * sharp/I-O), so it's unit-testable against synthetic pixel arrays instead of
 * real image files. Shared by the API (`ImagingService.convertImageToGrid`
 * wraps it with the sharp-based pixel extraction step) and the web
 * converter's live preview (a web worker resizes in the browser), so both
 * run exactly the same conversion.
 */
export function buildGridFromPixels(
  pixels: readonly Rgb[],
  width: number,
  height: number,
  colorCount: number,
  options: BuildGridOptions = {},
): BuildGridResult {
  if (pixels.length !== width * height) {
    throw new Error(`buildGridFromPixels: expected ${width * height} pixels, got ${pixels.length}`);
  }

  if (options.twoLevel) {
    return buildTwoLevelGrid(pixels, width, height, options.twoLevel, options.cleanup);
  }

  const transparent = options.transparent ?? null;
  if (transparent && transparent.length !== pixels.length) {
    throw new Error(
      `buildGridFromPixels: expected ${pixels.length} transparency flags, got ${transparent.length}`,
    );
  }
  // Weights only when there is a subject: without one the palette is chosen
  // exactly as it always was.
  const weights = options.subjects?.length
    ? subjectWeights(width, height, options.subjects, options.subjectWeighting)
    : undefined;
  // Transparent pixels (#22) and cells off a shaped pegboard (#42) are not
  // colours to stitch: leave them out of the palette choice entirely (and
  // their weights with them). Both become empty cells.
  const lattice = options.lattice;
  const boardMask = lattice ? latticeMask(lattice, width, height) : null;
  const excluded: Uint8Array | null =
    transparent || boardMask
      ? Uint8Array.from(pixels, (_, i) =>
          transparent?.[i] || (boardMask && !boardMask[i]) ? 1 : 0,
        )
      : null;
  const opaquePixels = excluded ? pixels.filter((_, i) => !excluded[i]) : pixels;
  const opaqueWeights =
    excluded && weights ? Array.from(weights).filter((_, i) => !excluded[i]) : weights;
  let colors = opaquePixels.length
    ? chooseThreads(opaquePixels, colorCount, options.catalogue, opaqueWeights)
    : [];

  // Every pixel goes to its nearest *thread* (or, with blending on, to the
  // thread error diffusion picks). It used to go to its nearest k-means
  // centre and inherit that centre's thread, which misplaces pixels whenever
  // a centre sits between two threads.
  const threadLabs = colors.map((c) => c.lab);
  const strength = DITHER_STRENGTH[options.dither ?? 'none'];
  let rows: Int16Array[] = [];
  if (colors.length === 0) {
    // Nothing opaque at all: an empty pattern.
    for (let y = 0; y < height; y++) rows.push(new Int16Array(width).fill(EMPTY_CELL));
  } else if (strength > 0) {
    rows = ditherToPalette(
      pixels,
      width,
      height,
      threadLabs,
      strength,
      srgbToLab,
      excluded,
      lattice,
    );
  } else {
    const nearestThread = createNearestColorMatcher(threadLabs, srgbToLab);
    for (let y = 0; y < height; y++) {
      const row = new Int16Array(width);
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        row[x] = excluded?.[i] ? EMPTY_CELL : nearestThread(pixels[i]);
      }
      rows.push(row);
    }
  }

  let cleanup: CleanupReport | undefined;
  if (options.cleanup) {
    const stray = removeStrayStitches(rows, lattice);
    rows = stray.rows;
    let regionsMerged: number | undefined;
    if (options.minRegionSize) {
      const regions = mergeSmallRegions(rows, options.minRegionSize);
      rows = regions.rows;
      regionsMerged = regions.merged;
    }

    const counts = countDecodedCells(rows, colors.length);
    const merge = planRareColorMerge(
      colors.map((c) => c.lab),
      counts,
      minCellsPerColor(opaquePixels.length),
    );
    const colorsMerged = merge.filter((target, index) => target !== index).length;
    rows = remapCells(rows, merge);
    cleanup = {
      strayStitchesRemoved: stray.changed,
      colorsMerged,
      ...(regionsMerged !== undefined ? { regionsMerged } : {}),
    };
  }

  // Drop colours nothing uses any more (after dedupe or cleanup) and number
  // the rest 0..n-1 in their original order.
  const counts = countDecodedCells(rows, colors.length);
  const compact = new Array<number>(colors.length).fill(EMPTY_CELL);
  const kept: DmcColor[] = [];
  colors.forEach((color, index) => {
    if (counts[index] > 0) {
      compact[index] = kept.length;
      kept.push(color);
    }
  });
  rows = remapCells(rows, compact);
  colors = kept;

  const symbols = assignSymbols(colors.length);
  const palette: PaletteEntry[] = colors.map((color, index) => ({
    index,
    symbol: symbols[index],
    color,
  }));

  const grid = rows.map((row) => encodeRow(Array.from(row, (v) => (v === EMPTY_CELL ? null : v))));
  return cleanup ? { palette, grid, cleanup } : { palette, grid };
}

/**
 * Filet crochet: filled blocks (palette index 0, the thread) where the photo
 * is darker than the cut-off, open mesh (empty cells) elsewhere. Cleanup
 * removes lone blocks and lone holes the same way it removes stray stitches.
 */
function buildTwoLevelGrid(
  pixels: readonly Rgb[],
  width: number,
  height: number,
  twoLevel: { thread: DmcColor; cutoff?: number },
  withCleanup = false,
): BuildGridResult {
  let { rows } = twoLevelRows(pixels, width, height, twoLevel.cutoff);
  let cleanup: CleanupReport | undefined;
  if (withCleanup) {
    // Stray-stitch removal skips empty cells, so give open mesh a value of its own.
    const OPEN = 1;
    const stray = removeStrayStitches(rows.map((r) => r.map((v) => (v === EMPTY_CELL ? OPEN : v))));
    rows = stray.rows.map((r) => r.map((v) => (v === OPEN ? EMPTY_CELL : v)));
    cleanup = { strayStitchesRemoved: stray.changed, colorsMerged: 0 };
  }
  const anyFilled = rows.some((r) => r.some((v) => v === 0));
  const palette: PaletteEntry[] = anyFilled
    ? [{ index: 0, symbol: assignSymbols(1)[0], color: twoLevel.thread }]
    : [];
  const grid = rows.map((row) => encodeRow(Array.from(row, (v) => (v === EMPTY_CELL ? null : v))));
  return cleanup ? { palette, grid, cleanup } : { palette, grid };
}
