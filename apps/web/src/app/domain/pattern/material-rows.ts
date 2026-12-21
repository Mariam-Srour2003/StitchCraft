import {
  estimateMaterial,
  formatMaterialQuantity,
  mosaicSettings,
  quiltSquareFor,
} from '@hobbygrid/color';
import {
  backstitchLengthByIndex,
  partialThreadByIndex,
  type PaletteEntry,
  type Pattern,
} from '@hobbygrid/types';

/** One colour of a pattern: how many cells use it and what to buy for it. */
export interface MaterialRow {
  entry: PaletteEntry;
  count: number;
  /** Skeins, drill bags, packs… to buy; undefined where the craft has no estimate. */
  buy?: number;
  /** `buy` as people read it ("⅜ yd"). */
  buyText?: string;
}

/**
 * Every colour the pattern uses, in palette order, with its cell count and
 * material estimate. Colours used only for backstitch or partial stitches
 * are included (with a count of 0) because they still need thread.
 */
export function materialRows(
  pattern: Pick<Pattern, 'type' | 'palette' | 'meta'>,
  perColor: readonly number[],
  /** Strands for skein estimates; undefined uses the fabric's usual number. */
  strands: number | undefined,
): MaterialRow[] {
  const { meta } = pattern;
  const lineLengths = backstitchLengthByIndex(meta.backstitches, pattern.palette.length);
  const partials = partialThreadByIndex(meta.partialStitches, pattern.palette.length);
  return pattern.palette
    .map((entry, i) => {
      const estimate = estimateMaterial(pattern.type, perColor[i] ?? 0, {
        fabricCount: meta.fabricCount,
        meshCount: meta.meshCount,
        strands,
        backstitchLength: lineLengths[i],
        partialStitches: partials[i],
        tileSizeMm: mosaicSettings(meta).tileSizeMm,
        mosaicMaterial: meta.mosaicMaterial,
        quiltSquareIn: quiltSquareFor(meta),
      });
      return {
        row: {
          entry,
          count: perColor[i] ?? 0,
          buy: estimate?.quantity,
          buyText: estimate ? formatMaterialQuantity(estimate) : undefined,
        },
        extra: lineLengths[i] + partials[i],
      };
    })
    .filter(({ row, extra }) => row.count > 0 || extra > 0)
    .map(({ row }) => row);
}
