import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import {
  ImportColorSetDto as ImportColorSetDtoShape,
  MAX_COLOR_SET_NAME_LENGTH,
  PATTERN_TYPE_VALUES,
  PatternType,
} from '@hobbygrid/types';

import { trimString } from './create-color-set.dto';

/** Largest pasted text or CSV accepted (500 colours is ~25 kB; this leaves room for long names). */
export const MAX_IMPORT_TEXT_LENGTH = 200_000;

/**
 * POST /color-sets/import: JSON with the pasted `text`, or multipart with
 * a CSV `file` (every other field then arrives as a string).
 */
export class ImportColorSetDto implements ImportColorSetDtoShape {
  @Transform(trimString)
  @IsString()
  @MinLength(1, { message: 'The set needs a name' })
  @MaxLength(MAX_COLOR_SET_NAME_LENGTH)
  name!: string;

  @IsOptional()
  @IsIn(PATTERN_TYPE_VALUES)
  craftHint?: PatternType;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_IMPORT_TEXT_LENGTH)
  text?: string;

  /** Make the set from the lines that could be read, reporting the rest, instead of refusing. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  skipInvalidLines?: boolean;
}
