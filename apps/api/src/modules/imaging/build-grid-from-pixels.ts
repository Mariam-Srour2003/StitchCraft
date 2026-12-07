import {
  assignSymbols,
  beadColorsForConversion,
  craftProfile,
  createNearestColorMatcher,
  ditherToPalette,
  DEFAULT_BEAD_CATALOGUE_ID,
  DMC_COLORS,
  fillPalette,
  findBeadCatalogue,
  findDmcByCode,
  kMeansQuantize,
  labHistogram,
  twoLevelRows,
  nearestDmc,
  planRareColorMerge,
  srgbToLab,
} from '@hobbygrid/color';
import type {
  DitherMode,
  DmcColor,
  EncodedRow,
  PaletteEntry,
  PatternType,
  Rgb,
} from '@hobbygrid/types';
import {
  countDecodedCells,
  EMPTY_CELL,
  encodeRow,
  mergeSmallRegions,
  remapCells,
  removeStrayStitches,
} from '@hobbygrid/types';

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

/** Share of each stitch's colour miss passed on to its neighbours, per mode. */
export const DITHER_STRENGTH: Record<DitherMode, number> = { none: 0, light: 0.5, full: 1 };

/**
 * The colours a conversion matches against: the chosen bead line's opaque
 * beads for fuse beads (Perler when none is named), DMC thread otherwise.
 */
export function conversionCatalogue(
  targetType: PatternType | undefined,
  beadCatalogueId: string | undefined,
): readonly DmcColor[] {
  if (!targetType || craftProfile(targetType).palette !== 'beads') return DMC_COLORS;
  const catalogue =
    findBeadCatalogue(beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  if (!catalogue) throw new Error('The default bead catalogue is missing');
  return beadColorsForConversion(catalogue);
}

/** Paint by number needs solid areas to paint, so it never blends colours. */
export function effectiveDither(
  targetType: PatternType | undefined,
  dither: DitherMode | undefined,
): DitherMode {
  if (targetType && !craftProfile(targetType).converter.allowsDither) return 'none';
  return dither ?? 'none';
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
 * Picks up to `colorCount` DMC threads for these pixels: k-means finds the
 * image's main colours, each snaps to its nearest thread, and when two snap
 * to the same thread the palette is topped back up with the threads that
 * reduce the colour error most (fillPalette). Before the top-up, asking for
 * 30 colours delivered about 22 on photos. Fewer come back only when more
 * would not change the picture, e.g. a six-colour logo.
 */
export function chooseThreads(
  pixels: readonly Rgb[],
  colorCount: number,
  catalogue: readonly DmcColor[] = DMC_COLORS,
): DmcColor[] {
  const snapped: DmcColor[] = [];
  for (const centre of kMeansQuantize(pixels, colorCount)) {
    const thread = nearestDmc(centre, catalogue).color;
    if (!snapped.includes(thread)) snapped.push(thread);
  }
  if (snapped.length >= colorCount) return snapped;
  return fillPalette(labHistogram(pixels, srgbToLab), snapped, catalogue, colorCount);
}

/**
 * The deterministic core of image conversion: choose threads (quantize ->
 * DMC-match -> dedupe -> top up) -> map pixels to threads (optionally
 * blended) ->
 * (cleanup) -> assign symbols -> build the grid. Pure (no
 * sharp/I-O), so it's unit-testable against synthetic pixel arrays instead of
 * real image files. `ImagingService.convertImageToGrid` wraps this with the
 * sharp-based pixel extraction step.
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

  let colors = chooseThreads(pixels, colorCount, options.catalogue);

  // Every pixel goes to its nearest *thread* (or, with blending on, to the
  // thread error diffusion picks). It used to go to its nearest k-means
  // centre and inherit that centre's thread, which misplaces pixels whenever
  // a centre sits between two threads.
  const threadLabs = colors.map((c) => c.lab);
  const strength = DITHER_STRENGTH[options.dither ?? 'none'];
  let rows: Int16Array[] = [];
  if (strength > 0) {
    rows = ditherToPalette(pixels, width, height, threadLabs, strength, srgbToLab);
  } else {
    const nearestThread = createNearestColorMatcher(threadLabs, srgbToLab);
    for (let y = 0; y < height; y++) {
      const row = new Int16Array(width);
      for (let x = 0; x < width; x++) {
        row[x] = nearestThread(pixels[y * width + x]);
      }
      rows.push(row);
    }
  }

  let cleanup: CleanupReport | undefined;
  if (options.cleanup) {
    const stray = removeStrayStitches(rows);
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
      minCellsPerColor(width * height),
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
