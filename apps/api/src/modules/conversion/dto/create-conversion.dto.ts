import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import {
  BASEPLATE_SIZES,
  BEAD_CATALOGUE_IDS,
  MOSAIC_PIECE_SIZES_MM,
  QUILT_SQUARE_SIZES_IN,
} from '@hobbygrid/color';
import {
  BEAD_STITCH_VALUES,
  BeadStitch,
  BOARD_SHAPE_VALUES,
  BoardShape,
  DITHER_MODES,
  DitherMode,
  MOSAIC_MATERIAL_VALUES,
  MosaicMaterial,
  MAX_PATTERN_DIMENSION,
  PATTERN_TYPE_VALUES,
  PatternType,
} from '@hobbygrid/types';

/**
 * Wire DTO for the multipart POST /conversions request. Deliberately
 * separate from @hobbygrid/types' CreateConversionDto: that shape assumes
 * a JSON body with a pre-uploaded `sourceImageRef`, whereas this endpoint
 * takes the source image itself as the multipart `file` field, and every
 * other field arrives as a form-data string that needs coercion.
 */
export class CreateConversionDto {
  @IsString()
  projectId!: string;

  @IsIn(PATTERN_TYPE_VALUES)
  targetType!: PatternType;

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
  useAiBackgroundRemoval?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  useAiUpscale?: boolean;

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

  /** Mosaics: what the pieces are (tiles, building bricks, puzzle cubes, sticky notes). */
  @IsOptional()
  @IsIn(MOSAIC_MATERIAL_VALUES)
  mosaicMaterial?: MosaicMaterial;

  /** Building-brick mosaics: studs along one side of the baseplate. */
  @IsOptional()
  @Type(() => Number)
  @IsIn(BASEPLATE_SIZES)
  baseplateStuds?: number;

  /** Mosaics: piece side in mm (tiles, bricks, cubes, notes or rhinestones). */
  @IsOptional()
  @Type(() => Number)
  @IsIn(MOSAIC_PIECE_SIZES_MM)
  tileSizeMm?: number;

  /** Tile mosaics: grout gap in mm. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10)
  groutMm?: number;

  /** Pixel quilts: finished square side in inches. */
  @IsOptional()
  @Type(() => Number)
  @IsIn(QUILT_SQUARE_SIZES_IN)
  quiltSquareIn?: number;

  @IsOptional()
  @IsIn(BOARD_SHAPE_VALUES)
  boardShape?: BoardShape;
}
