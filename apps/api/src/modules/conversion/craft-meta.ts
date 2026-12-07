import { craftProfile, mosaicSettings, quiltSquareFor } from '@hobbygrid/color';
import type { ConversionParams, PatternMeta } from '@hobbygrid/types';

/**
 * What a converted mosaic or pixel quilt remembers about its size: tile size,
 * grout gap and grout colour for mosaics, the finished square for quilts.
 * Other crafts get nothing here.
 */
export function tileAndQuiltMeta(
  params: Pick<ConversionParams, 'targetType' | 'tileSizeMm' | 'groutMm' | 'quiltSquareIn'>,
): Pick<PatternMeta, 'tileSizeMm' | 'groutMm' | 'groutColor' | 'quiltSquareIn'> {
  switch (craftProfile(params.targetType).sizing) {
    case 'tile-size':
      return mosaicSettings(params);
    case 'quilt-square':
      return { quiltSquareIn: quiltSquareFor(params) };
    default:
      return {};
  }
}
