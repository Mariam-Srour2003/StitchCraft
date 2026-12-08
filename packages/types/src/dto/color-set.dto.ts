import type { ColorSetColor } from '../models/color-set.model';
import type { PatternType } from '../models/pattern.model';

export interface CreateColorSetDto {
  name: string;
  craftHint?: PatternType;
  colors: ColorSetColor[];
}

/** Only what changes; `craftHint: null` clears the hint. */
export type UpdateColorSetDto = Partial<Omit<CreateColorSetDto, 'craftHint'>> & {
  craftHint?: PatternType | null;
};

/** A set made from pasted text or a CSV file (`code,name,hex`, `name,hex` or `#RRGGBB` lines). */
export interface ImportColorSetDto {
  name: string;
  craftHint?: PatternType;
  /** The pasted text; a CSV upload sends the file instead. */
  text?: string;
}

/** A set made from the colours an existing pattern uses. */
export interface ColorSetFromPatternDto {
  patternId: string;
  /** Defaults to "Colours from <pattern name>". */
  name?: string;
}
