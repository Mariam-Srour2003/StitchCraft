import { craftProfile, mosaicSettings, quiltSquareFor } from '@hobbygrid/color';
import type { ConversionParams, PatternMeta } from '@hobbygrid/types';

/**
 * What a converted mosaic or pixel quilt remembers about its size: material,
 * piece size, gap and grout colour (and baseplate size for bricks) for
 * mosaics, the finished square for quilts. Other crafts get nothing here.
 */
export function tileAndQuiltMeta(
  params: Pick<
    ConversionParams,
    'targetType' | 'tileSizeMm' | 'groutMm' | 'quiltSquareIn' | 'mosaicMaterial' | 'baseplateStuds'
  >,
): Pick<
  PatternMeta,
  'tileSizeMm' | 'groutMm' | 'groutColor' | 'quiltSquareIn' | 'mosaicMaterial' | 'baseplateStuds'
> {
  switch (craftProfile(params.targetType).sizing) {
    case 'tile-size': {
      const settings = mosaicSettings(params);
      return {
        tileSizeMm: settings.tileSizeMm,
        groutMm: settings.groutMm,
        groutColor: settings.groutColor,
        // Tiles are the default; only other materials are written down.
        ...(settings.material !== 'tile' ? { mosaicMaterial: settings.material } : {}),
        ...(settings.material === 'brick'
          ? { baseplateStuds: settings.sectionSide ?? undefined }
          : {}),
      };
    }
    case 'quilt-square':
      return { quiltSquareIn: quiltSquareFor(params) };
    default:
      return {};
  }
}
