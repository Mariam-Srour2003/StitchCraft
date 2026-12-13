import type { BeadCatalogue, BeadFinish, DmcColor, Lab, Rgb } from '@hobbygrid/types';

import { ciede2000 } from '../difference/ciede2000';
import { srgbToLab } from '../space/srgb-lab';
import { BEAD_CATALOGUES } from './index';

/** How close a substitute looks, in words. */
export type MatchQuality = 'Exact' | 'Very close' | 'Close' | 'Noticeable' | 'Different';

/**
 * ΔE (CIEDE2000) is how different two colours look to an average eye: 0 is
 * identical, about 1 is the smallest difference most people can see side by
 * side, 2-3 shows only when you look closely, and above 10 they read as
 * different colours. Each label applies below its limit; anything past the
 * last one is "Different".
 */
export const MATCH_QUALITY_LIMITS: readonly { below: number; quality: MatchQuality }[] = [
  { below: 1, quality: 'Exact' },
  { below: 3, quality: 'Very close' },
  { below: 6, quality: 'Close' },
  { below: 12, quality: 'Noticeable' },
];

export function matchQuality(deltaE: number): MatchQuality {
  return MATCH_QUALITY_LIMITS.find((limit) => deltaE < limit.below)?.quality ?? 'Different';
}

/** Anything with a colour: a bead, a DMC thread, or a custom colour. */
export interface SubstituteSource {
  rgb: Rgb;
  lab?: Lab;
  finish?: BeadFinish;
}

export interface BeadSubstitute {
  color: DmcColor;
  /** CIEDE2000 difference from the original colour. */
  deltaE: number;
  quality: MatchQuality;
  /**
   * Whether the bead has the original's finish. False when the target line
   * has no bead of that finish (no glow beads in that line, say) and the
   * nearest bead of any finish was used, or when finishes weren't filtered.
   */
  sameFinish: boolean;
}

export interface SubstituteOptions {
  /** How many substitutes to return, closest first. Default 3. */
  count?: number;
  /**
   * Only suggest beads of the same finish (a solid for a solid, a glow for a
   * glow), falling back to any finish when the line has none. Default true.
   */
  sameFinish?: boolean;
}

/** Standard (5 mm) or mini (2.5-2.6 mm) beads; only beads of one class share a pegboard. */
export type BeadSizeClass = 'standard' | 'mini';

export function beadSizeClass(catalogue: Pick<BeadCatalogue, 'beadSizeMm'>): BeadSizeClass {
  return catalogue.beadSizeMm >= 4 ? 'standard' : 'mini';
}

/** The other bead lines whose beads fit the same pegboards, in catalogue order. */
export function compatibleCatalogues(catalogue: BeadCatalogue): BeadCatalogue[] {
  const size = beadSizeClass(catalogue);
  return BEAD_CATALOGUES.filter((c) => c.id !== catalogue.id && beadSizeClass(c) === size);
}

/**
 * The beads in `target` that look closest to `color`, nearest first. Ties
 * keep the target catalogue's order, so the result never depends on sorting
 * details.
 */
export function findSubstitutes(
  color: SubstituteSource,
  target: BeadCatalogue,
  { count = 3, sameFinish = true }: SubstituteOptions = {},
): BeadSubstitute[] {
  const lab = color.lab ?? srgbToLab(color.rgb);
  const finish = color.finish ?? 'solid';
  const sameFinishColors = sameFinish
    ? target.colors.filter((c) => (c.finish ?? 'solid') === finish)
    : target.colors;
  const finishMatched = sameFinishColors.length > 0;
  const candidates = finishMatched ? sameFinishColors : target.colors;
  return candidates
    .map((c, order) => ({ color: c, deltaE: ciede2000(lab, c.lab), order }))
    .sort((a, b) => a.deltaE - b.deltaE || a.order - b.order)
    .slice(0, Math.max(0, count))
    .map(({ color: c, deltaE }) => ({
      color: c,
      deltaE,
      quality: matchQuality(deltaE),
      sameFinish: (c.finish ?? 'solid') === finish,
    }));
}

export interface PaletteConversionStep {
  /** Index of the colour in the original palette. */
  from: number;
  original: SubstituteSource;
  substitute: BeadSubstitute;
  /** Index of the substitute in `palette`. */
  to: number;
}

export interface PaletteMerge {
  /** The bead several original colours became. */
  color: DmcColor;
  /** Indices in the original palette, in order. */
  from: number[];
}

export interface PaletteConversion {
  steps: PaletteConversionStep[];
  /** The new palette: each substitute once, in order of first use. */
  palette: DmcColor[];
  /** Original colours that ended up as the same bead. */
  merges: PaletteMerge[];
  /** Average and largest ΔE over the original colours (0 for an empty palette). */
  averageDeltaE: number;
  maxDeltaE: number;
}

/**
 * Maps every colour of a palette to its closest bead in `target`. Two
 * originals that land on the same bead become one palette colour; those
 * merges are reported so people can see which distinctions disappear.
 */
export function convertPattern(
  palette: readonly SubstituteSource[],
  target: BeadCatalogue,
  options: Pick<SubstituteOptions, 'sameFinish'> = {},
): PaletteConversion {
  const newPalette: DmcColor[] = [];
  const indexByCode = new Map<string, number>();
  const steps = palette.map((original, from): PaletteConversionStep => {
    const [substitute] = findSubstitutes(original, target, { ...options, count: 1 });
    if (!substitute) throw new Error(`The ${target.line} catalogue has no colours`);
    let to = indexByCode.get(substitute.color.code);
    if (to === undefined) {
      to = newPalette.push(substitute.color) - 1;
      indexByCode.set(substitute.color.code, to);
    }
    return { from, original, substitute, to };
  });
  const merges = newPalette
    .map((color, to) => ({ color, from: steps.filter((s) => s.to === to).map((s) => s.from) }))
    .filter((merge) => merge.from.length > 1);
  const deltas = steps.map((s) => s.substitute.deltaE);
  return {
    steps,
    palette: newPalette,
    merges,
    averageDeltaE: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0,
    maxDeltaE: deltas.length ? Math.max(...deltas) : 0,
  };
}
