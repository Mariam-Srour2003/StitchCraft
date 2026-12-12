import { IsBoolean } from 'class-validator';

import type { SetCommentsEnabledDto as Shape } from '@hobbygrid/types';

export class SetCommentsEnabledDto implements Shape {
  @IsBoolean()
  enabled!: boolean;
}
