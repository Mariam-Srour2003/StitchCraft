import { Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

import { BEAD_CATALOGUE_IDS } from '@hobbygrid/color';
import {
  Bead3dSpec,
  CreateBead3dProjectDto as CreateBead3dProjectDtoShape,
} from '@hobbygrid/types';

/** The template's own fields are checked by `findBead3dSpecProblem` in the service. */
export class CreateBead3dProjectDto implements CreateBead3dProjectDtoShape {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsObject()
  spec!: Bead3dSpec;

  @IsOptional()
  @IsIn(BEAD_CATALOGUE_IDS)
  beadCatalogueId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  boardPegs?: number;

  @IsOptional()
  @IsObject()
  fills?: Record<string, string>;
}
