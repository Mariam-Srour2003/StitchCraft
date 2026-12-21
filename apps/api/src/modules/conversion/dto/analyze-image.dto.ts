import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

import { BEAD_CATALOGUE_IDS } from '@hobbygrid/color';
import {
  BEAD_STITCH_VALUES,
  BeadStitch,
  BOARD_SHAPE_VALUES,
  BoardShape,
  DITHER_MODES,
  DitherMode,
  MAX_PATTERN_DIMENSION,
  MOSAIC_MATERIAL_VALUES,
  MosaicMaterial,
  PATTERN_TYPE_VALUES,
  PatternType,
} from '@hobbygrid/types';

/** Multipart fields for POST /conversions/analyze (the image is the `file` field). */
export class AnalyzeImageDto {
  @IsIn(PATTERN_TYPE_VALUES)
  targetType!: PatternType;

  /** Language the AI second opinion is written in. */
  @IsOptional()
  @IsIn(['en', 'ar'])
  language?: 'en' | 'ar';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PATTERN_DIMENSION)
  width!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PATTERN_DIMENSION)
  height!: number;

  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(100)
  colorCount!: number;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  enhance?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  cleanup?: boolean;

  @IsOptional()
  @IsIn(DITHER_MODES)
  dither?: DitherMode;

  @IsOptional()
  @IsIn(BEAD_CATALOGUE_IDS)
  beadCatalogueId?: string;

  /** Mosaics: what the pieces are; bricks, cubes and sticky notes have fixed colours. */
  @IsOptional()
  @IsIn(MOSAIC_MATERIAL_VALUES)
  mosaicMaterial?: MosaicMaterial;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  pixelArt?: boolean;

  /** Give detected faces more of the palette's colours; absent = the craft's default. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  subjectWeighting?: boolean;

  /** Knitting only: stitches per 10 cm from the knitter's gauge swatch. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  stitchGauge?: number;

  /** Knitting only: rows per 10 cm. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  rowGauge?: number;

  /** One of the user's own colour sets, matched against instead of DMC or the bead line. */
  @IsOptional()
  @IsUUID()
  colorSetId?: string;

  @IsOptional()
  @IsIn(BEAD_STITCH_VALUES)
  beadStitch?: BeadStitch;

  /** Filet crochet only: brightness cut-off 0-255 (darker = filled); unset = automatic (Otsu). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(255)
  filetThreshold?: number;

  @IsOptional()
  @IsIn(BOARD_SHAPE_VALUES)
  boardShape?: BoardShape;
}
