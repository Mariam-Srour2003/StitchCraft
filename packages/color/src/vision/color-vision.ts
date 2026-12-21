import type { PaletteEntry } from '@hobbygrid/types';

import { ciede2000 } from '../difference/ciede2000';
import { hexToRgb, rgbToHex, srgbToLab } from '../space/srgb-lab';

/** The colour-vision deficiencies follow-along previews can simulate. */
export type ColorVision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export const COLOR_VISION_OPTIONS: readonly { value: ColorVision; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'deuteranopia', label: 'Deuteranopia (green-blind)' },
  { value: 'protanopia', label: 'Protanopia (red-blind)' },
  { value: 'tritanopia', label: 'Tritanopia (blue-blind)' },
];

type Matrix = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

/**
 * Machado, Oliveira & Fernandes (2009), "A Physiologically-based Model for
 * Simulation of Color Vision Deficiency", Table 1, severity 1.0 (dichromacy).
 * Row-major, applied to linear RGB.
 */
const MACHADO_2009: Readonly<Record<Exclude<ColorVision, 'normal'>, Matrix>> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
};

/** How a colour looks with this colour vision (an approximation, not a diagnosis). */
export function simulateColorVision(hex: string, vision: ColorVision): string {
  if (vision === 'normal') return hex.toUpperCase();
  const { r, g, b } = hexToRgb(hex);
  const lin = [toLinear(r), toLinear(g), toLinear(b)];
  const m = MACHADO_2009[vision];
  const out = m.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]);
  return rgbToHex({ r: toSrgb(out[0]), g: toSrgb(out[1]), b: toSrgb(out[2]) }).toUpperCase();
}

/** A pair of palette colours that look alike with some colour vision. */
export interface ConfusablePair {
  a: PaletteEntry;
  b: PaletteEntry;
  /** CIEDE2000 between the two as simulated. */
  deltaE: number;
}

/**
 * Below this, two simulated colours are hard to tell apart at chart size;
 * around 10 CIEDE2000 is where "noticeably different" ends for small patches.
 */
export const CONFUSABLE_DELTA_E = 10;

/**
 * Pairs of colours that look clearly different with normal vision but alike
 * with `vision`: the ones to tell apart by symbol, or to swap for a stitcher
 * who sees colour that way. Closest pairs first.
 */
export function confusableColors(
  palette: readonly PaletteEntry[],
  vision: Exclude<ColorVision, 'normal'>,
  threshold = CONFUSABLE_DELTA_E,
): ConfusablePair[] {
  const normal = palette.map((e) => srgbToLab(hexToRgb(e.color.hex)));
  const seen = palette.map((e) => srgbToLab(hexToRgb(simulateColorVision(e.color.hex, vision))));
  const pairs: ConfusablePair[] = [];
  for (let i = 0; i < palette.length; i++) {
    for (let j = i + 1; j < palette.length; j++) {
      const simulated = ciede2000(seen[i], seen[j]);
      if (simulated < threshold && ciede2000(normal[i], normal[j]) >= threshold) {
        pairs.push({ a: palette[i], b: palette[j], deltaE: Math.round(simulated * 10) / 10 });
      }
    }
  }
  return pairs.sort((x, y) => x.deltaE - y.deltaE);
}
