import type { PatternType } from './pattern.model';

/**
 * One colour in a user's own colour set: a bead, yarn, tile or paint they
 * own. Only what a person can type or paste is stored; RGB and Lab are
 * worked out when the set is used.
 */
export interface ColorSetColor {
  /** The maker's code, if it has one (e.g. "H01"). Unique within the set. */
  code?: string;
  name: string;
  /** "#RRGGBB", upper case. */
  hex: string;
}

/**
 * A user's own list of colours - "the 24 yarn colours on my shelf" - that
 * photos can be converted with instead of a bundled catalogue.
 */
export interface ColorSet {
  id: string;
  userId: string;
  name: string;
  /** The craft the set is meant for, if any. Only a hint: any craft can use any set. */
  craftHint?: PatternType;
  colors: ColorSetColor[];
  createdAt: string;
  updatedAt: string;
}

export const MAX_COLOR_SET_COLORS = 500;
export const MAX_COLOR_SET_NAME_LENGTH = 80;
export const MAX_COLOR_NAME_LENGTH = 80;
export const MAX_COLOR_CODE_LENGTH = 20;
