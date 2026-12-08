import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  MAX_COLOR_SET_COLORS,
  MAX_COLOR_SET_NAME_LENGTH,
  PATTERN_TYPE_VALUES,
  PatternType,
  UpdateColorSetDto as UpdateColorSetDtoShape,
} from '@hobbygrid/types';

import { ColorSetColorInput } from './color-set-color.input';
import { trimString } from './create-color-set.dto';
import { UniqueColorCodes } from './unique-color-codes.validator';

export class UpdateColorSetDto implements UpdateColorSetDtoShape {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1, { message: 'The set needs a name' })
  @MaxLength(MAX_COLOR_SET_NAME_LENGTH)
  name?: string;

  /** null clears the hint. */
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsIn(PATTERN_TYPE_VALUES)
  craftHint?: PatternType | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'A set needs at least one colour' })
  @ArrayMaxSize(MAX_COLOR_SET_COLORS, {
    message: `A set holds at most ${MAX_COLOR_SET_COLORS} colours`,
  })
  @ValidateNested({ each: true })
  @Type(() => ColorSetColorInput)
  @UniqueColorCodes()
  colors?: ColorSetColorInput[];
}
