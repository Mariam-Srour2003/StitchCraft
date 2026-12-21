import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, Max, Min } from 'class-validator';

import { SHOP_REGIONS } from '@hobbygrid/color';
import type { SyncedSettings } from '@hobbygrid/types';

/** The same limits the web app's settings page uses. */
export class SyncedSettingsDto implements SyncedSettings {
  @Type(() => Number)
  @IsInt()
  @Min(6)
  @Max(40)
  fabricCount!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(6)
  drillSizeMm!: number;

  @IsIn(['auto', 1, 2, 3])
  strands!: 'auto' | 1 | 2 | 3;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  stitchesPerHour!: number;

  @IsIn(['auto', ...SHOP_REGIONS])
  shopRegion!: string;
}
