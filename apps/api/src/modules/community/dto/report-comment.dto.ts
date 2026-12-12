import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import type { ReportCommentDto as Shape, ReportReason } from '@hobbygrid/types';
import { REPORT_REASON_VALUES } from '@hobbygrid/types';

export class ReportCommentDto implements Shape {
  @IsIn(REPORT_REASON_VALUES)
  reason!: ReportReason;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
}
