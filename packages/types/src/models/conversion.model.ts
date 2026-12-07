import type { PatternType } from './pattern.model';

export type ConversionJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

/**
 * Colour blending: how much each stitch's colour miss is passed on to its
 * neighbours (error diffusion). Off keeps solid areas; light and full blend
 * threads so gradients don't band, at the cost of more scattered stitches.
 */
export type DitherMode = 'none' | 'light' | 'full';
export const DITHER_MODES: readonly DitherMode[] = ['none', 'light', 'full'];

export interface ConversionParams {
  sourceImageRef: string;
  targetType: PatternType;
  width: number;
  height: number;
  /** Number of colors to reduce the source image to. */
  colorCount: number;
  useAiBackgroundRemoval?: boolean;
  useAiUpscale?: boolean;
  /** Auto-improve the photo (contrast, saturation, denoise) before converting. */
  enhance?: boolean;
  /** Tidy the result: remove lone "confetti" stitches, merge barely-used colours. */
  cleanup?: boolean;
  /** Colour blending; 'none' when absent. Ignored for paint by number. */
  dither?: DitherMode;
  /** Fuse beads only: the bead line to match colours against (a BeadCatalogue id). */
  beadCatalogueId?: string;
  /** Tile mosaics only: tile side in mm. */
  tileSizeMm?: number;
  /** Tile mosaics only: grout gap in mm. */
  groutMm?: number;
  /** Pixel quilts only: finished square side in inches. */
  quiltSquareIn?: number;
}

export interface ConversionJob {
  id: string;
  userId: string;
  status: ConversionJobStatus;
  progress: number;
  params: ConversionParams;
  resultPatternId?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}
