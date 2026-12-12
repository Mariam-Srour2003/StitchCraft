import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import type { ModerationOutcome, ResolveReportsDto as Shape } from '@hobbygrid/types';
import { MODERATION_OUTCOME_VALUES } from '@hobbygrid/types';

export class ResolveReportsDto implements Shape {
  @IsIn(MODERATION_OUTCOME_VALUES)
  outcome!: ModerationOutcome;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  reportIds?: string[];

  @IsOptional()
  @IsBoolean()
  revokeLink?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
