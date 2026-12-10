import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import type { ModerationOutcome, ResolveCommentReportsDto as Shape } from '@hobbygrid/types';
import { MODERATION_OUTCOME_VALUES } from '@hobbygrid/types';

export class ResolveCommentReportsDto implements Shape {
  @IsIn(MODERATION_OUTCOME_VALUES)
  outcome!: ModerationOutcome;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
