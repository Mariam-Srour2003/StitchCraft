import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import type {
  ChallengeEntrySort,
  ChallengeStatus,
  SubmitChallengeEntryDto as SubmitShape,
} from '@hobbygrid/types';
import { CHALLENGE_ENTRY_SORT_VALUES, CHALLENGE_STATUS_VALUES } from '@hobbygrid/types';

export const CHALLENGE_ENTRIES_DEFAULT_PAGE_SIZE = 24;
export const CHALLENGE_ENTRIES_MAX_PAGE_SIZE = 48;

export class ListChallengesQueryDto {
  @IsOptional()
  @IsIn(CHALLENGE_STATUS_VALUES)
  status?: ChallengeStatus;
}

export class ChallengeEntriesQueryDto {
  @IsOptional()
  @IsIn(CHALLENGE_ENTRY_SORT_VALUES)
  sort?: ChallengeEntrySort;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CHALLENGE_ENTRIES_MAX_PAGE_SIZE)
  limit?: number;
}

export class SubmitChallengeEntryDto implements SubmitShape {
  @IsUUID()
  patternId!: string;
}
