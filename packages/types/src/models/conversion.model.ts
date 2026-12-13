import type { BeadStitch, BoardShape, PatternType, MosaicMaterial } from './pattern.model';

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
  /**
   * Pixel art: resize nearest-neighbour so edges stay crisp; blending and
   * cleanup are forced off.
   */
  pixelArt?: boolean;
  /**
   * Subject weighting: when the photo has a face, give it more of the
   * palette's colours (fewer go to the background). Absent: on for every
   * craft whose profile focuses on faces by default (all but paint by number).
   */
  subjectWeighting?: boolean;
  /** Knitting only: stitches per 10 cm, remembered on the pattern so its finished size is right. */
  stitchGauge?: number;
  /** Knitting only: rows per 10 cm. */
  rowGauge?: number;
  /**
   * One of the user's own colour sets (a ColorSet id): colours are matched
   * against it instead of DMC or the bead line, for crafts that allow it.
   */
  colorSetId?: string;
  /** Bead weaving only: peyote or brick, which sets the offset lattice beads are sampled on. */
  beadStitch?: BeadStitch;
  /**
   * Two-level crafts (filet crochet) only: the brightness cut-off, 0-255;
   * pixels darker than it become filled blocks. Unset means automatic (Otsu).
   */
  filetThreshold?: number;
  /** Mosaics only: what the pieces are (#59); sets the colours matched and the piece size. */
  mosaicMaterial?: MosaicMaterial;
  /** Building-brick mosaics only: studs along one side of the baseplate. */
  baseplateStuds?: number;
  /** Tile mosaics only: tile side in mm. */
  tileSizeMm?: number;
  /** Tile mosaics only: grout gap in mm. */
  groutMm?: number;
  /** Pixel quilts only: finished square side in inches. */
  quiltSquareIn?: number;
  /**
   * Fuse beads only: the pegboard's shape. On a hexagon or round board the
   * photo is sampled on its hex lattice and `width` is pegs across.
   */
  boardShape?: BoardShape;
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
