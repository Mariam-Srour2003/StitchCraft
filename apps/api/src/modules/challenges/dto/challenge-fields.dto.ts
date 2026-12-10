import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import type {
  CreateChallengeDto as CreateShape,
  PatternType,
  UpdateChallengeDto as UpdateShape,
} from '@hobbygrid/types';
import {
  CHALLENGE_DESCRIPTION_MAX_LENGTH,
  CHALLENGE_MAX_ENTRIES_LIMIT,
  CHALLENGE_THEME_MAX_LENGTH,
  CHALLENGE_TITLE_MAX_LENGTH,
  PATTERN_TYPE_VALUES,
} from '@hobbygrid/types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * A new challenge, from a moderator. Dates are ISO 8601 with an offset or Z
 * and stored as UTC; the service checks that the end comes after the start.
 */
export class CreateChallengeDto implements CreateShape {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHALLENGE_TITLE_MAX_LENGTH)
  title!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHALLENGE_THEME_MAX_LENGTH)
  theme!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(CHALLENGE_DESCRIPTION_MAX_LENGTH)
  description!: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(PATTERN_TYPE_VALUES.length)
  @IsIn(PATTERN_TYPE_VALUES, { each: true })
  allowedCrafts?: PatternType[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CHALLENGE_MAX_ENTRIES_LIMIT)
  maxEntriesPerUser?: number;

  @IsISO8601({ strict: true })
  startsAt!: string;

  @IsISO8601({ strict: true })
  endsAt!: string;
}

/** Changes to a challenge. Every field is optional. */
export class UpdateChallengeDto implements UpdateShape {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHALLENGE_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CHALLENGE_THEME_MAX_LENGTH)
  theme?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CHALLENGE_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(PATTERN_TYPE_VALUES.length)
  @IsIn(PATTERN_TYPE_VALUES, { each: true })
  allowedCrafts?: PatternType[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CHALLENGE_MAX_ENTRIES_LIMIT)
  maxEntriesPerUser?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  startsAt?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  endsAt?: string;
}
