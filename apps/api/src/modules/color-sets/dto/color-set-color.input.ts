import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

import {
  ColorSetColor,
  MAX_COLOR_CODE_LENGTH,
  MAX_COLOR_NAME_LENGTH,
  normalizeHex,
} from '@hobbygrid/types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One colour of a set as sent by the client: names trimmed, codes optional, hex normalised. */
export class ColorSetColorInput implements ColorSetColor {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsString()
  @MaxLength(MAX_COLOR_CODE_LENGTH)
  code?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Every colour needs a name' })
  @MaxLength(MAX_COLOR_NAME_LENGTH)
  name!: string;

  // "#abc", "abcdef" and "#ABCDEF" all become "#AABBCC"/"#ABCDEF"; anything else stays as sent and fails.
  @Transform(({ value }) => (typeof value === 'string' ? (normalizeHex(value) ?? value) : value))
  @IsString()
  @Matches(/^#[0-9A-F]{6}$/, { message: 'hex must be a colour such as #87CEEB' })
  hex!: string;
}
