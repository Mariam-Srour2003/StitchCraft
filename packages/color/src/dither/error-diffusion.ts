import type { CellLattice, Lab, Rgb } from '@hobbygrid/types';
import { EMPTY_CELL, latticeMask, latticeNeighbours } from '@hobbygrid/types';

import { createNearestLabMatcher } from '../match/nearest-color-index';

/**
 * Maps pixels onto a palette with Floyd-Steinberg error diffusion: whatever
 * colour a stitch misses by is passed on to the stitches not yet placed
 * (7/16 right, 3/16 below-left, 5/16 below, 1/16 below-right), so from a
 * step back the mix of threads averages out to the photo's real colour.
 * Gradients stop banding, at the price of more scattered stitches.
 *
 * Works in Lab (the space colour distances are measured in) and runs each
 * row in alternating directions, which avoids the diagonal "worms" a
 * left-to-right-only pass leaves. `strength` scales the error passed on:
 * 1 is classic full diffusion, 0.5 a lighter blend with far fewer lone
 * stitches, 0 is plain nearest colour. Deterministic.
 *
 * `transparent` (optional, one entry per pixel, non-zero = transparent)
 * marks pixels that become empty cells (-1): they get no thread, and no
 * error is diffused into or out of them, so a sprite's colours don't bleed
 * across its transparent background.
 *
 * On a staggered lattice (peyote, brick, a hexagon or round pegboard) the
 * error goes to the beads each bead actually touches that aren't placed
 * yet: 7/16 to the next one along the row, 9/16 shared by those in the
 * rows below. Cells that don't exist on a shaped board come back empty
 * (-1) and take no error.
 *
 * Returns one Int16Array of palette indexes per row.
 */
export function ditherToPalette(
  pixels: readonly Rgb[],
  width: number,
  height: number,
  paletteLabs: readonly Lab[],
  strength: number,
  toLab: (rgb: Rgb) => Lab,
  transparent?: ArrayLike<number> | null,
  lattice?: CellLattice,
): Int16Array[] {
  if (pixels.length !== width * height) {
    throw new Error(`ditherToPalette: expected ${width * height} pixels, got ${pixels.length}`);
  }
  if (lattice && (lattice.offset !== 'none' || lattice.outline)) {
    return ditherOnLattice(
      pixels,
      width,
      height,
      paletteLabs,
      strength,
      toLab,
      lattice,
      transparent,
    );
  }
  const nearest = createNearestLabMatcher(paletteLabs);
  const k = Math.max(0, Math.min(1, strength));

  // Working copy of the image in Lab, which absorbs the diffused error.
  const L = new Float64Array(width * height);
  const A = new Float64Array(width * height);
  const B = new Float64Array(width * height);
  const labCache = new Map<number, Lab>();
  pixels.forEach((p, i) => {
    const key = (p.r << 16) | (p.g << 8) | p.b;
    let lab = labCache.get(key);
    if (!lab) {
      lab = toLab(p);
      labCache.set(key, lab);
    }
    L[i] = lab.l;
    A[i] = lab.a;
    B[i] = lab.b;
  });

  const rows: Int16Array[] = [];
  for (let y = 0; y < height; y++) {
    const row = new Int16Array(width);
    const leftToRight = y % 2 === 0;
    const step = leftToRight ? 1 : -1;
    for (let n = 0; n < width; n++) {
      const x = leftToRight ? n : width - 1 - n;
      const i = y * width + x;
      if (transparent?.[i]) {
        row[x] = EMPTY;
        continue;
      }
      // Keep accumulated error inside real colours, or a long run of misses
      // can push a pixel somewhere no thread is near and spread artefacts.
      const lab = { l: clamp(L[i], 0, 100), a: clamp(A[i], -128, 127), b: clamp(B[i], -128, 127) };
      const index = nearest(lab);
      row[x] = index;
      if (k === 0) continue;

      const chosen = paletteLabs[index];
      const el = (lab.l - chosen.l) * k;
      const ea = (lab.a - chosen.a) * k;
      const eb = (lab.b - chosen.b) * k;
      const spread = (xx: number, yy: number, share: number) => {
        if (xx < 0 || xx >= width || yy >= height) return;
        const j = yy * width + xx;
        if (transparent?.[j]) return;
        L[j] += el * share;
        A[j] += ea * share;
        B[j] += eb * share;
      };
      spread(x + step, y, 7 / 16);
      spread(x - step, y + 1, 3 / 16);
      spread(x, y + 1, 5 / 16);
      spread(x + step, y + 1, 1 / 16);
    }
    rows.push(row);
  }
  return rows;
}

/** An empty cell (EMPTY_CELL in @hobbygrid/types). */
const EMPTY = -1;

function ditherOnLattice(
  pixels: readonly Rgb[],
  width: number,
  height: number,
  paletteLabs: readonly Lab[],
  strength: number,
  toLab: (rgb: Rgb) => Lab,
  lattice: CellLattice,
  transparent?: ArrayLike<number> | null,
): Int16Array[] {
  const nearest = createNearestLabMatcher(paletteLabs);
  const k = Math.max(0, Math.min(1, strength));
  const mask = latticeMask(lattice, width, height);
  const L = new Float64Array(width * height);
  const A = new Float64Array(width * height);
  const B = new Float64Array(width * height);
  pixels.forEach((p, i) => {
    const lab = toLab(p);
    L[i] = lab.l;
    A[i] = lab.a;
    B[i] = lab.b;
  });

  const rows: Int16Array[] = [];
  for (let y = 0; y < height; y++) {
    const row = new Int16Array(width).fill(EMPTY_CELL);
    const leftToRight = y % 2 === 0;
    for (let n = 0; n < width; n++) {
      const x = leftToRight ? n : width - 1 - n;
      const i = y * width + x;
      if ((mask && !mask[i]) || transparent?.[i]) continue;
      const lab = { l: clamp(L[i], 0, 100), a: clamp(A[i], -128, 127), b: clamp(B[i], -128, 127) };
      const index = nearest(lab);
      row[x] = index;
      if (k === 0) continue;

      // Neighbours not placed yet: further along this row, or in a later row.
      const along: number[] = [];
      const below: number[] = [];
      for (const cell of latticeNeighbours(lattice, x, y, width, height)) {
        if (transparent?.[cell.y * width + cell.x]) continue;
        if (cell.y > y) below.push(cell.y * width + cell.x);
        else if (cell.y === y && (leftToRight ? cell.x > x : cell.x < x)) {
          along.push(cell.y * width + cell.x);
        }
      }
      const alongShare = along.length ? (below.length ? 7 / 16 : 1) : 0;
      const belowShare = below.length ? 1 - alongShare : 0;
      const chosen = paletteLabs[index];
      const el = (lab.l - chosen.l) * k;
      const ea = (lab.a - chosen.a) * k;
      const eb = (lab.b - chosen.b) * k;
      const spread = (cells: number[], share: number) => {
        for (const j of cells) {
          L[j] += (el * share) / cells.length;
          A[j] += (ea * share) / cells.length;
          B[j] += (eb * share) / cells.length;
        }
      };
      spread(along, alongShare);
      spread(below, belowShare);
    }
    rows.push(row);
  }
  return rows;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
