import type { MosaicMaterial, PatternMeta, PatternType } from '@hobbygrid/types';

import { canvasMesh, craftProfile, type MaterialColumnLabel } from '../crafts/craft-profiles';
import { DEFAULT_QUILT_SQUARE_IN, formatYards, quiltYardsNeeded } from '../crafts/pixel-quilt';
import { MOSAIC_MATERIALS, mosaicMaterialOf } from '../crafts/mosaic-materials';
import { DEFAULT_TILE_SIZE_MM, mosaicSettings, mosaicUnitsToBuy } from '../crafts/tile-mosaic';

/**
 * Shopping-quantity estimates: how many skeins of floss (cross-stitch) or bags
 * of drills (diamond painting) a given stitch/drill count needs. Shared by the
 * editor legend and the server-side materials CSV so both always agree.
 *
 * Cross-stitch model (documented so the numbers can be audited/tuned):
 * - One full cross on fabric with `count` stitches/inch has a cell side
 *   s = 2.54 / count cm. Each pass of thread covers two front diagonals
 *   (2 * s * sqrt(2)) plus roughly two cell-sides of travel on the back
 *   (2 * s): ~4.83 * s cm of thread *path* per stitch.
 * - That path is stitched with `strands` strands at once, pulled from a
 *   standard 6-strand, 8 m DMC skein (4800 strand-cm per skein).
 * - 30% is reserved for waste (thread tails, travelling between areas,
 *   re-threading), so 70% of the skein becomes stitches.
 * At 14-count with 2 strands this gives ~1900 stitches per skein, in line
 * with the common "about 1800-2000 stitches a skein" rule of thumb.
 *
 * Diamond-painting model: 10% spare drills (they get lost and some are
 * misshapen), sold in bags of 200.
 *
 * Fuse-bead model: 5% spare beads (they roll away), sold in packs of 1,000 -
 * the single-colour pack size Perler and Hama sell. Other pack sizes exist,
 * so the count itself is always shown alongside.
 *
 * Needlepoint model: tent stitch takes about 1.5 yards of thread per square
 * inch worked (Kreinik, "How to calculate thread amount": "The square
 * inches to be worked x 1.5 = thread yardage needed"), plus 10% spare (the
 * low end of the 10-20% Kreinik suggests). A colour's area is its stitch
 * count divided by mesh squared. The figure is a length of the yarn that
 * covers the canvas (one strand of tapestry wool or perle on 13-mesh), so
 * it is not comparable with cross stitch's strand-centimetres of floss, and
 * it is not converted into skeins: wool skein lengths differ by brand.
 *
 * Latch-hook model: one pre-cut piece per knot, sold in packs of 320
 * (Herrschners pre-cut rug yarn: "Each package contains 320 strands"), plus
 * 5% spare for pieces that pull out or get lost. Other brands pack
 * differently, so the knot count is always shown alongside.
 *
 * Seed-bead model (bead weaving): sold by weight. Beads per gram and the
 * spare share come from the craft profile (Delica 11/0: about 200 a gram,
 * 5% spare); the grams are rounded up.
 *
 * Tile mosaics: 10% spare tiles (cuts and breakage), in whole ~30 cm sheets
 * for the tile size; pixel quilts: width-of-fabric strips of the cut square
 * size, in yards rounded up to 1/8 yd. See crafts/tile-mosaic.ts and
 * crafts/pixel-quilt.ts for the figures and their sources.
 */

export const SKEIN_LENGTH_CM = 800;
export const SKEIN_STRANDS = 6;
export const THREAD_WASTE_FRACTION = 0.3;
export const DRILL_SPARE_FRACTION = 0.1;
export const DRILLS_PER_BAG = 200;
export const BEAD_SPARE_FRACTION = 0.05;
export const BEADS_PER_PACK = 1000;
export const NEEDLEPOINT_YARDS_PER_SQUARE_INCH = 1.5;
export const NEEDLEPOINT_YARN_SPARE_FRACTION = 0.1;
export const LATCH_HOOK_PIECES_PER_PACK = 320;
export const LATCH_HOOK_SPARE_FRACTION = 0.05;

const THREAD_PATH_PER_CELL_SIDE = 2 * Math.SQRT2 + 2;

/** The usual strand count for a given Aida count: 3 on coarse fabric, 1 on very fine. */
export function defaultStrandsForCount(fabricCount: number): number {
  if (fabricCount <= 11) return 3;
  if (fabricCount <= 18) return 2;
  return 1;
}

/** Full cross stitches one skein covers, after the waste allowance. */
export function stitchesPerSkein(
  fabricCount: number,
  strands = defaultStrandsForCount(fabricCount),
): number {
  const cellSideCm = 2.54 / fabricCount;
  const strandCmPerStitch = THREAD_PATH_PER_CELL_SIDE * cellSideCm * strands;
  const usableStrandCm = SKEIN_LENGTH_CM * SKEIN_STRANDS * (1 - THREAD_WASTE_FRACTION);
  return Math.floor(usableStrandCm / strandCmPerStitch);
}

export function skeinsNeeded(stitchCount: number, fabricCount: number, strands?: number): number {
  if (stitchCount <= 0) return 0;
  return Math.ceil(stitchCount / stitchesPerSkein(fabricCount, strands));
}

export function drillBagsNeeded(drillCount: number): number {
  if (drillCount <= 0) return 0;
  return Math.ceil((drillCount * (1 + DRILL_SPARE_FRACTION)) / DRILLS_PER_BAG);
}

export function beadPacksNeeded(beadCount: number): number {
  if (beadCount <= 0) return 0;
  return Math.ceil((beadCount * (1 + BEAD_SPARE_FRACTION)) / BEADS_PER_PACK);
}

/**
 * Unrounded yards of yarn for this many tent stitches on a canvas of
 * `meshCount` holes per inch, spare included - for adding up one colour
 * across patterns before rounding up once.
 */
export function needlepointYarnYardsFraction(stitchCount: number, meshCount: number): number {
  if (stitchCount <= 0 || meshCount <= 0) return 0;
  const squareInches = stitchCount / (meshCount * meshCount);
  return squareInches * NEEDLEPOINT_YARDS_PER_SQUARE_INCH * (1 + NEEDLEPOINT_YARN_SPARE_FRACTION);
}

/** Whole yards of yarn for this many tent stitches, spare included. */
export function needlepointYarnYards(stitchCount: number, meshCount: number): number {
  const yards = needlepointYarnYardsFraction(stitchCount, meshCount);
  return yards <= 0 ? 0 : Math.ceil(yards - 1e-9);
}

/** Packs of pre-cut latch-hook yarn for this many knots, spare included. */
export function latchHookPacksNeeded(knotCount: number): number {
  if (knotCount <= 0) return 0;
  return Math.ceil((knotCount * (1 + LATCH_HOOK_SPARE_FRACTION)) / LATCH_HOOK_PIECES_PER_PACK);
}

/** Grams of seed beads for a bead count: count plus spares, divided by beads per gram, rounded up. */
export function seedBeadGrams(beadCount: number, beadsPerGram: number, spareFraction = 0): number {
  if (beadCount <= 0 || beadsPerGram <= 0) return 0;
  // The epsilon absorbs float noise so an exact gram doesn't round up to the next.
  return Math.ceil((beadCount * (1 + spareFraction)) / beadsPerGram - 1e-9);
}

export interface MaterialEstimate {
  /** Whole units, except yards, which are multiples of 1/8. */
  quantity: number;
  unit: 'skein' | 'bag' | 'pack' | 'yard' | 'gram' | 'sheet' | 'piece' | 'pad';
}

/**
 * Estimate for one palette color. `null` for color-by-number, which is
 * painted rather than stitched or drilled, so there's no unit to buy by count.
 */
export function estimateMaterial(
  type: PatternType,
  count: number,
  options: {
    fabricCount?: number;
    /** Canvas crafts: holes per inch (the craft's usual mesh when absent). */
    meshCount?: number;
    strands?: number;
    backstitchLength?: number;
    /** Half and quarter stitches, in full-stitch equivalents (see `partialThreadByIndex`). */
    partialStitches?: number;
    /** Tile mosaics: tile side in mm, which sets tiles per sheet. */
    tileSizeMm?: number;
    /** Mosaics: what the pieces are (#59), which sets how they are bought. */
    mosaicMaterial?: MosaicMaterial;
    /** Pixel quilts: finished square side in inches. */
    quiltSquareIn?: number;
  } = {},
): MaterialEstimate | null {
  const { group, unit } = craftProfile(type).shopping;
  if (group === 'canvas-yarn') {
    const mesh = canvasMesh(type, options.meshCount) ?? 0;
    return { quantity: needlepointYarnYards(count, mesh), unit: 'yard' };
  }
  if (group === 'rug-yarn') return { quantity: latchHookPacksNeeded(count), unit: 'pack' };
  if (unit === 'gram') {
    const shopping = craftProfile(type).shopping;
    return {
      quantity: seedBeadGrams(count, shopping.perUnit ?? 1, shopping.spareFraction),
      unit: 'gram',
    };
  }
  if (unit === 'bag') return { quantity: drillBagsNeeded(count), unit: 'bag' };
  if (unit === 'pack') return { quantity: beadPacksNeeded(count), unit: 'pack' };
  if (unit === 'sheet') {
    // Tiles come in sheets; building bricks and cube squares loose; sticky notes in pads.
    const settings = mosaicSettings({
      tileSizeMm: options.tileSizeMm ?? DEFAULT_TILE_SIZE_MM,
      mosaicMaterial: options.mosaicMaterial,
    });
    return {
      quantity: mosaicUnitsToBuy(count, settings),
      unit: MOSAIC_MATERIALS[settings.material].buy.unit,
    };
  }
  if (unit === 'yard') {
    const square = options.quiltSquareIn ?? DEFAULT_QUILT_SQUARE_IN;
    return { quantity: quiltYardsNeeded(count, square), unit: 'yard' };
  }
  if (unit === 'skein') {
    const fabricCount = options.fabricCount ?? 14;
    // Cross stitches and backstitch in the same color come off the same skeins,
    // so their fractions are added before rounding up once.
    const skeins =
      skeinFraction(count + (options.partialStitches ?? 0), fabricCount, options.strands) +
      backstitchSkeinFraction(options.backstitchLength ?? 0, fabricCount);
    // The epsilon absorbs float noise so an exact skein doesn't round up to two.
    return { quantity: skeins <= 0 ? 0 : Math.ceil(skeins - 1e-9), unit: 'skein' };
  }
  return null;
}

/**
 * Unrounded skeins for a stitch count - for adding up one thread's needs
 * across several patterns (possibly on different fabrics) before rounding
 * up once, instead of rounding each pattern up separately.
 */
export function skeinFraction(stitchCount: number, fabricCount: number, strands?: number): number {
  if (stitchCount <= 0) return 0;
  return stitchCount / stitchesPerSkein(fabricCount, strands);
}

/**
 * A quantity to buy as people read it: whole units as a number ("3"),
 * fabric in eighths of a yard ("⅜ yd") rather than a decimal (0.375).
 */
export function formatMaterialQuantity(estimate: MaterialEstimate): string {
  return estimate.unit === 'yard' ? formatYards(estimate.quantity) : String(estimate.quantity);
}

/**
 * Column header for shopping quantities by pattern type; null when the type
 * isn't bought by count. Mosaics name what their material is bought as
 * ("Tile sheets", "1 x 1 plates", "Pads of 100").
 */
export function materialColumnLabel(
  type: PatternType,
  meta?: Pick<PatternMeta, 'mosaicMaterial'>,
): MaterialColumnLabel | string | null {
  if (craftProfile(type).sizing === 'tile-size') return mosaicMaterialOf(meta).buy.label;
  return craftProfile(type).shopping.columnLabel;
}

/**
 * Thread for backstitch, as an unrounded skein fraction. A backstitch line
 * uses about three times its length in thread (the front line plus
 * overlapping double-length stitches on the back), usually with a single
 * strand; the same 30% waste allowance as cross stitches applies.
 */
export const BACKSTITCH_THREAD_FACTOR = 3;

export function backstitchSkeinFraction(
  lengthInCells: number,
  fabricCount: number,
  strands = 1,
): number {
  if (lengthInCells <= 0) return 0;
  const strandCm = (lengthInCells * 2.54 * BACKSTITCH_THREAD_FACTOR * strands) / fabricCount;
  const usableStrandCm = SKEIN_LENGTH_CM * SKEIN_STRANDS * (1 - THREAD_WASTE_FRACTION);
  return strandCm / usableStrandCm;
}
