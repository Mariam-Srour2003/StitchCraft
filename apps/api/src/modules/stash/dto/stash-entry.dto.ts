import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { STASH_KIND_VALUES, STASH_LIMITS, StashKind } from '@hobbygrid/types';

export class StashEntryDto {
  @IsIn(STASH_KIND_VALUES)
  kind!: StashKind;

  @IsString()
  @MinLength(1)
  @MaxLength(STASH_LIMITS.keyLength)
  key!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(STASH_LIMITS.labelLength)
  label!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/)
  hex!: string;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(STASH_LIMITS.maxQuantity)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(STASH_LIMITS.unitLength)
  unit?: string | null;
}

export class MergeStashDto {
  @IsArray()
  @ArrayMaxSize(STASH_LIMITS.entries)
  @ValidateNested({ each: true })
  @Type(() => StashEntryDto)
  entries!: StashEntryDto[];
}

export class StashEntryRefDto {
  @IsIn(STASH_KIND_VALUES)
  kind!: StashKind;

  @IsString()
  @MinLength(1)
  @MaxLength(STASH_LIMITS.keyLength)
  key!: string;
}
