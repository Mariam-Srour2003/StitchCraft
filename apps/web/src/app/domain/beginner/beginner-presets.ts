import type { BeginnerSize } from '@hobbygrid/color';
import { boardsNeeded, craftProfile, DEFAULT_BEAD_CATALOGUE_ID } from '@hobbygrid/color';
import type { AnalyzeImageParams, PatternType } from '@hobbygrid/types';
import { MAX_PATTERN_DIMENSION } from '@hobbygrid/types';

import type { SizingDefaults } from '@app/domain/pattern/pattern-rules';
import { boardPegsFor, physicalUnit, usesBeads } from '@app/domain/pattern/pattern-rules';

/**
 * Beginner mode's converter choices, worked out from the craft profile: the
 * three size presets, the colour cap and the settings a first pattern should
 * use (no blending, specks tidied away).
 */

export const SIZE_LABELS: Readonly<Record<BeginnerSize, string>> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

export const SIZE_BLURBS: Readonly<Record<BeginnerSize, string>> = {
  small: 'Quick to make - great for a first go.',
  medium: 'A nice afternoon project.',
  large: 'More detail, takes longer.',
};

const clamp = (n: number) => Math.max(1, Math.min(MAX_PATTERN_DIMENSION, Math.round(n) || 1));

/** The beginner settings for a craft; throws for a craft beginner mode doesn't offer. */
function beginnerProfile(type: PatternType) {
  const beginner = craftProfile(type).beginner;
  if (!beginner) throw new Error(`${type} is not offered in beginner mode`);
  return beginner;
}

/** How many colours a beginner pattern of this craft uses (8 to 12). */
export function beginnerColorCount(type: PatternType): number {
  return beginnerProfile(type).maxColors;
}

/**
 * Pattern size for a preset: the preset's width, and a height that keeps the
 * photo's shape (`aspect` = width / height).
 */
export function presetDimensions(
  type: PatternType,
  size: BeginnerSize,
  aspect: number,
): { width: number; height: number } {
  const width = clamp(beginnerProfile(type).widths[size]);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return { width, height: clamp(width / safeAspect) };
}

export interface PresetDetails {
  width: number;
  height: number;
  /** Finished size in whole centimetres. */
  cm: { width: number; height: number };
  /** Fuse beads: how many pegboards it needs; null for other crafts. */
  boards: number | null;
}

/** A preset's size, plus what that means in real life: centimetres and boards. */
export function presetDetails(
  type: PatternType,
  size: BeginnerSize,
  aspect: number,
  sizing: SizingDefaults,
): PresetDetails {
  const { width, height } = presetDimensions(type, size, aspect);
  const unit = physicalUnit(type, {}, sizing);
  // Fabric is measured in stitches per inch; drills and beads by their size in mm.
  const cmPerCell = craftProfile(type).sizing === 'fabric-count' ? 2.54 / unit : unit / 10;
  return {
    width,
    height,
    cm: {
      width: Math.max(1, Math.round(width * cmPerCell)),
      height: Math.max(1, Math.round(height * cmPerCell)),
    },
    boards: craftProfile(type).boardGuides
      ? boardsNeeded(width, height, boardPegsFor({})).total
      : null,
  };
}

/**
 * Everything the API gets for a beginner conversion: the preset size, the
 * capped colours, no blending (solid areas are easier to follow) and the
 * clean-up that tidies away single specks.
 */
export function beginnerConversionParams(
  type: PatternType,
  size: BeginnerSize,
  aspect: number,
): AnalyzeImageParams {
  return {
    targetType: type,
    ...presetDimensions(type, size, aspect),
    colorCount: beginnerColorCount(type),
    enhance: false,
    cleanup: true,
    dither: 'none',
    ...(usesBeads(type) ? { beadCatalogueId: DEFAULT_BEAD_CATALOGUE_ID } : {}),
  };
}
