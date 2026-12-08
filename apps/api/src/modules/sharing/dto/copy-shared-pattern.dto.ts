import { IsOptional, IsString } from 'class-validator';

import type { CopySharedPatternDto as Shape } from '@hobbygrid/types';

export class CopySharedPatternDto implements Shape {
  @IsOptional()
  @IsString()
  projectId?: string;
}
