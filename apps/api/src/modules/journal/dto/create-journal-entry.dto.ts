import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { JOURNAL_LIMITS } from '@hobbygrid/types';

/** Sent as multipart form fields, beside an optional `photo` file. */
export class CreateJournalEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(JOURNAL_LIMITS.noteLength)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === null ? undefined : value))
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(JOURNAL_LIMITS.maxMinutes)
  minutes?: number;

  /** The day the work happened (ISO date); today when absent. */
  @IsOptional()
  @IsDateString()
  workedOn?: string;
}
