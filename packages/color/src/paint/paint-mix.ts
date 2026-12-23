import type { Rgb } from '@hobbygrid/types';

import { ciede2000 } from '../difference/ciede2000';
import type { Lab } from '@hobbygrid/types';

import {
  hexToRgb,
  linearChannelToSrgb,
  rgbToHex,
  srgbChannelToLinear,
  srgbToLab,
  xyzToLab,
} from '../space/srgb-lab';

export interface Paint {
  /** English name, also the translation key: "White", "Blue". */
  name: string;
  hex: string;
}

/**
 * A basic acrylic set most paint-by-number painters own or can buy anywhere:
 * titanium white, black, a primary red, yellow and blue, and burnt umber for
 * browns and skin. The hex values are typical of those tubes, not any brand.
 */
export const BASIC_PAINTS: readonly Paint[] = [
  { name: 'White', hex: '#F5F5F0' },
  { name: 'Black', hex: '#1E1E1E' },
  { name: 'Red', hex: '#C8202F' },
  { name: 'Yellow', hex: '#F7C600' },
  { name: 'Blue', hex: '#1F3F99' },
  { name: 'Brown', hex: '#6B3E26' },
];

export interface PaintMix {
  /** Paints and their parts, most parts first: 3 White + 1 Blue. */
  parts: { paint: Paint; parts: number }[];
  /** The colour the mix should give, as "#RRGGBB". */
  hex: string;
  /** CIEDE2000 difference from the colour asked for. */
  deltaE: number;
  /** How close: under 3 'close', under 8 'near', else 'rough'. */
  match: 'close' | 'near' | 'rough';
}

/** Linear reflectance can't be 0 for the logarithm; even black paint reflects a little. */
const FLOOR = 0.002;

/**
 * The simplest mix of up to three paints (1-8 parts each) that comes closest
 * to a colour. Pigments mix subtractively, so the model takes a weighted
 * geometric mean of linear reflectance per channel (yellow and blue give
 * green, not grey). It is a starting point: real paints vary by brand and
 * dry a little darker, so painters should test a dab.
 */
export function suggestMix(
  target: Rgb,
  paints: readonly Paint[] = BASIC_PAINTS,
  maxParts = 8,
): PaintMix | null {
  if (paints.length === 0) return null;
  const targetLab = srgbToLab(target);
  const logs = paints.map((p) => {
    const rgb = hexToRgb(p.hex);
    return [rgb.r, rgb.g, rgb.b].map((c) => Math.log(Math.max(FLOOR, srgbChannelToLinear(c))));
  });

  // Search every mix with the cheap Lab distance, keep the best few, then
  // rank those by CIEDE2000 (about 12,000 mixes per colour).
  const shortlist: { combo: number[]; parts: number[]; d: number }[] = [];
  const KEEP = 24;
  const consider = (combo: number[], parts: number[]) => {
    const lab = mixLab(logs, combo, parts);
    const d = (lab.l - targetLab.l) ** 2 + (lab.a - targetLab.a) ** 2 + (lab.b - targetLab.b) ** 2;
    if (shortlist.length < KEEP || d < shortlist[shortlist.length - 1].d) {
      shortlist.push({ combo, parts, d });
      shortlist.sort((x, y) => x.d - y.d);
      if (shortlist.length > KEEP) shortlist.pop();
    }
  };

  const n = paints.length;
  for (let a = 0; a < n; a++) {
    consider([a], [1]);
    for (let b = a + 1; b < n; b++) {
      for (let pa = 1; pa <= maxParts; pa++) {
        for (let pb = 1; pb <= maxParts; pb++) {
          if (gcd(pa, pb) === 1) consider([a, b], [pa, pb]);
        }
      }
      for (let c = b + 1; c < n; c++) {
        for (let pa = 1; pa <= maxParts; pa++) {
          for (let pb = 1; pb <= maxParts; pb++) {
            for (let pc = 1; pc <= maxParts; pc++) {
              if (gcd(gcd(pa, pb), pc) === 1) consider([a, b, c], [pa, pb, pc]);
            }
          }
        }
      }
    }
  }

  // Prefer fewer paints, then fewer parts, unless a mix is clearly closer.
  const size = (parts: number[]) => parts.length * 100 + parts.reduce((x, y) => x + y, 0);
  let best: { combo: number[]; parts: number[]; rgb: Rgb; deltaE: number } | null = null;
  for (const { combo, parts } of shortlist) {
    const rgb = mixRgb(logs, combo, parts);
    const deltaE = ciede2000(srgbToLab(rgb), targetLab);
    if (
      !best ||
      deltaE < best.deltaE - 0.5 ||
      (deltaE < best.deltaE + 0.5 && size(parts) < size(best.parts))
    ) {
      best = { combo, parts, rgb, deltaE };
    }
  }

  const found = best as { combo: number[]; parts: number[]; rgb: Rgb; deltaE: number } | null;
  if (!found) return null;
  const parts = found.combo
    .map((paint, i) => ({ paint: paints[paint], parts: found.parts[i] }))
    .sort((x, y) => y.parts - x.parts);
  const deltaE = Math.round(found.deltaE * 10) / 10;
  return {
    parts,
    hex: rgbToHex(found.rgb),
    deltaE,
    match: deltaE < 3 ? 'close' : deltaE < 8 ? 'near' : 'rough',
  };
}

/** Mixed linear reflectance per channel: the weighted geometric mean. */
function mixLinear(logs: number[][], combo: number[], parts: number[]): [number, number, number] {
  let total = 0;
  for (const p of parts) total += p;
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    let sum = 0;
    for (let i = 0; i < combo.length; i++) sum += (parts[i] / total) * logs[combo[i]][k];
    out[k] = Math.exp(sum);
  }
  return out;
}

function mixLab(logs: number[][], combo: number[], parts: number[]): Lab {
  const [lr, lg, lb] = mixLinear(logs, combo, parts);
  return xyzToLab({
    x: (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) * 100,
    y: (lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175) * 100,
    z: (lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041) * 100,
  });
}

function mixRgb(logs: number[][], combo: number[], parts: number[]): Rgb {
  const [r, g, b] = mixLinear(logs, combo, parts).map((v) =>
    Math.round(Math.min(255, Math.max(0, linearChannelToSrgb(v)))),
  );
  return { r, g, b };
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
