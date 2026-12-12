import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

import type {
  CreateSalDto as CreateShape,
  SalParticipationDto as ParticipationShape,
  SalProgressDto as ProgressShape,
  UpdateSalDto as UpdateShape,
} from '@hobbygrid/types';
import {
  SAL_CREDIT_MAX_LENGTH,
  SAL_DESCRIPTION_MAX_LENGTH,
  SAL_MAX_PARTS,
  SAL_TITLE_MAX_LENGTH,
} from '@hobbygrid/types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateSalDto implements CreateShape {
  @IsUUID()
  patternId!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(SAL_TITLE_MAX_LENGTH)
  title!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(SAL_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(SAL_CREDIT_MAX_LENGTH)
  creditName?: string;

  /** One date per part; the service checks the order and the chart height. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SAL_MAX_PARTS)
  @IsISO8601({ strict: true }, { each: true })
  unlockDates!: string[];
}

export class UpdateSalDto implements UpdateShape {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(SAL_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(SAL_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(SAL_CREDIT_MAX_LENGTH)
  creditName?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SAL_MAX_PARTS)
  @IsISO8601({ strict: true }, { each: true })
  unlockDates?: string[];
}

export class SalParticipationDto implements ParticipationShape {
  @IsOptional()
  @IsBoolean()
  showName?: boolean;
}

export class SalProgressDto implements ProgressShape {
  @IsBoolean()
  done!: boolean;
}

export class ListSalsQueryDto {
  /** `mine`: stitch-alongs the signed-in viewer hosts or joined. */
  @IsOptional()
  @IsIn(['all', 'mine'])
  scope?: 'all' | 'mine';
}
