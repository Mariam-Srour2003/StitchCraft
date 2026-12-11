import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

import {
  TEXT_DESIGN_CRAFTS,
  TEXT_DESIGN_LIMITS,
  TextDesignCraft,
  TextDesignParams,
} from '@hobbygrid/types';

/** Body of POST /conversions/text-design. */
export class TextDesignDto implements TextDesignParams {
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(TEXT_DESIGN_LIMITS.maxDescription)
  description!: string;

  @IsIn(TEXT_DESIGN_CRAFTS)
  targetType!: TextDesignCraft;

  @Type(() => Number)
  @IsInt()
  @Min(TEXT_DESIGN_LIMITS.minSide)
  @Max(TEXT_DESIGN_LIMITS.maxSide)
  width!: number;

  @Type(() => Number)
  @IsInt()
  @Min(TEXT_DESIGN_LIMITS.minSide)
  @Max(TEXT_DESIGN_LIMITS.maxSide)
  height!: number;

  @Type(() => Number)
  @IsInt()
  @Min(TEXT_DESIGN_LIMITS.minColors)
  @Max(TEXT_DESIGN_LIMITS.maxColors)
  colorCount!: number;
}
