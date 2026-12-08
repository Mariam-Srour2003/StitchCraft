import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import type { GalleryLicence, PatternType, PublishToGalleryDto as Shape } from '@hobbygrid/types';
import { GALLERY_LICENCE_VALUES, PATTERN_TYPE_VALUES } from '@hobbygrid/types';

export class PublishToGalleryDto implements Shape {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsIn(PATTERN_TYPE_VALUES)
  craftType!: PatternType;

  @IsIn(GALLERY_LICENCE_VALUES)
  licence!: GalleryLicence;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  creditName?: string;

  /** Checked again in the service: publishing needs an explicit `true`. */
  @IsBoolean()
  rightsConfirmed!: boolean;
}
