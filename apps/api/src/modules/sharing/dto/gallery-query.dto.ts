import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import type { GallerySort, PatternType } from '@hobbygrid/types';
import { GALLERY_SORT_VALUES, PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import { GALLERY_MAX_PAGE_SIZE } from '../gallery-query';

export class GalleryQueryDto {
  @IsOptional()
  @IsIn(PATTERN_TYPE_VALUES)
  craft?: PatternType;

  @IsOptional()
  @IsIn(GALLERY_SORT_VALUES)
  sort?: GallerySort;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(GALLERY_MAX_PAGE_SIZE)
  limit?: number;
}
