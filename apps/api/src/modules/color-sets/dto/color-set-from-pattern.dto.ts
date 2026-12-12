import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import {
  ColorSetFromPatternDto as ColorSetFromPatternDtoShape,
  MAX_COLOR_SET_NAME_LENGTH,
} from '@hobbygrid/types';

import { trimString } from './create-color-set.dto';

export class ColorSetFromPatternDto implements ColorSetFromPatternDtoShape {
  @IsString()
  @MinLength(1)
  patternId!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1, { message: 'The set needs a name' })
  @MaxLength(MAX_COLOR_SET_NAME_LENGTH)
  name?: string;
}
