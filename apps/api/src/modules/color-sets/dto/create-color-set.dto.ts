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
  ValidateNested,
} from 'class-validator';

import {
  CreateColorSetDto as CreateColorSetDtoShape,
  MAX_COLOR_SET_COLORS,
  MAX_COLOR_SET_NAME_LENGTH,
  PATTERN_TYPE_VALUES,
  PatternType,
} from '@hobbygrid/types';

import { ColorSetColorInput } from './color-set-color.input';
import { UniqueColorCodes } from './unique-color-codes.validator';

export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateColorSetDto implements CreateColorSetDtoShape {
  @Transform(trimString)
  @IsString()
  @MinLength(1, { message: 'The set needs a name' })
  @MaxLength(MAX_COLOR_SET_NAME_LENGTH)
  name!: string;

  @IsOptional()
  @IsIn(PATTERN_TYPE_VALUES)
  craftHint?: PatternType;

  @IsArray()
  @ArrayMinSize(1, { message: 'A set needs at least one colour' })
  @ArrayMaxSize(MAX_COLOR_SET_COLORS, {
    message: `A set holds at most ${MAX_COLOR_SET_COLORS} colours`,
  })
  @ValidateNested({ each: true })
  @Type(() => ColorSetColorInput)
  @UniqueColorCodes()
  colors!: ColorSetColorInput[];
}
