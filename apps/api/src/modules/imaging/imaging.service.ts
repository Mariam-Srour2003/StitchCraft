import { craftProfile } from '@hobbygrid/color';
import { Inject, Injectable } from '@nestjs/common';

import sharp from 'sharp';

import {
  AnalyzeImageParams,
  DitherMode,
  ImageAnalysis,
  PatternType,
  TextDesign,
  TextDesignParams,
  VisionAdvice,
} from '@hobbygrid/types';

import { AI_PROVIDER, AiProvider } from './ai-provider';
import { analyzeImage } from './analyze-image';
import { renderTextDesign } from './render-text-design';
import {
  buildGridFromPixels,
  BuildGridResult,
  conversionCatalogue,
  effectiveDither,
  minPaintAreaCells,
} from './build-grid-from-pixels';
import { stitchPixels } from './stitch-pixels';

export interface ConvertImageOptions {
  width: number;
  height: number;
  colorCount: number;
  useAiBackgroundRemoval?: boolean;
  useAiUpscale?: boolean;
  /** Stretch contrast, lift saturation and denoise before shrinking to stitch size. */
  enhance?: boolean;
  /** Remove confetti stitches and fold barely-used colours into close ones. */
  cleanup?: boolean;
  /** Colour blending; ignored for paint by number, which needs solid areas. */
  dither?: DitherMode;
  /** Fuse beads only: the bead line to match colours against. */
  beadCatalogueId?: string;
  /** Paint by number also merges areas too small to paint when cleaning up. */
  targetType?: PatternType;
}

@Injectable()
export class ImagingService {
  constructor(@Inject(AI_PROVIDER) private readonly aiProvider: AiProvider) {}

  async convertImageToGrid(
    imageBuffer: Buffer,
    opts: ConvertImageOptions,
  ): Promise<BuildGridResult> {
    let working = imageBuffer;

    // Both AI steps degrade gracefully: if requested but no provider is
    // configured, the classic pipeline just proceeds without them.
    if (opts.useAiBackgroundRemoval && this.aiProvider.isConfigured()) {
      working = await this.aiProvider.removeBackground(working);
    }
    if (opts.useAiUpscale && this.aiProvider.isConfigured()) {
      working = await this.aiProvider.upscale(working);
    }

    const pixels = await stitchPixels(working, opts.width, opts.height, opts.enhance);
    return buildGridFromPixels(pixels, opts.width, opts.height, opts.colorCount, {
      cleanup: opts.cleanup,
      dither: effectiveDither(opts.targetType, opts.dither),
      catalogue: conversionCatalogue(opts.targetType, opts.beadCatalogueId),
      minRegionSize:
        opts.targetType && craftProfile(opts.targetType).converter.paintRegions
          ? minPaintAreaCells(opts.width * opts.height)
          : undefined,
    });
  }

  /**
   * The image advisor: how well will this photo stitch at these settings,
   * and what would make it better? Runs the same pipeline as a conversion on
   * a small copy, plus face detection.
   */
  analyze(imageBuffer: Buffer, params: AnalyzeImageParams): Promise<ImageAnalysis> {
    return analyzeImage(imageBuffer, params);
  }

  /** Whether drawing designs from a description is switched on. */
  textDesignAvailable(): Promise<boolean> {
    return this.aiProvider.textDesignAvailable();
  }

  /**
   * A design drawn by the AI from a description, as a PNG of one pixel per
   * cell. The converter then treats it like a photo of exactly that size,
   * so its colours are matched to real threads or beads the usual way.
   */
  async textDesign(params: TextDesignParams): Promise<TextDesign> {
    return renderTextDesign(await this.aiProvider.textDesign(params));
  }

  /** Whether the optional AI second opinion is switched on. */
  visionAdviceAvailable(): Promise<boolean> {
    return this.aiProvider.visionAdviceAvailable();
  }

  /**
   * AI second opinion on a photo. Sends a small, upright copy - plenty for a
   * model to judge composition, and much less to upload.
   */
  async visionAdvice(imageBuffer: Buffer, params: AnalyzeImageParams): Promise<VisionAdvice> {
    const small = await sharp(imageBuffer)
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    return this.aiProvider.visionAdvice(small, params);
  }
}
