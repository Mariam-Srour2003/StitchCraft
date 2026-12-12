import {
  assignSymbols,
  kMeansQuantize,
  nearestColorIndex,
  nearestDmc,
  srgbToLab,
} from '@hobbygrid/color';
import type { DmcColor, EncodedRow, PaletteEntry, Rgb } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { centeredBox, crop, type RgbaImage } from '@app/domain/image/image-ops';

/** Colours a photo face uses at most: enough for a picture, few enough to buy. */
export const PHOTO_FACE_MAX_COLORS = 8;

/**
 * Turns a photo into one face of a 3D build, in the browser: crops the
 * photo's centre to the piece's shape, averages it down to one pixel per
 * bead, picks up to `maxColors` colours with the same k-means the converter
 * uses, matches them to beads in the line, and fills only the cells that
 * already hold a bead - so doorways, slots and gable steps stay empty.
 */
export function photoToPieceContent(
  photo: RgbaImage,
  width: number,
  height: number,
  occupied: readonly (readonly boolean[])[],
  beadColors: readonly DmcColor[],
  maxColors = PHOTO_FACE_MAX_COLORS,
): { palette: PaletteEntry[]; grid: EncodedRow[] } {
  const cropped = crop(photo, centeredBox(width / height, photo.width / photo.height));
  const pixels = resample(cropped, width, height);
  const used: Rgb[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (occupied[y]?.[x]) used.push(pixels[y * width + x]);
  }
  if (used.length === 0)
    return { palette: [], grid: encodeGrid(occupied.map((r) => r.map(() => null))) };

  const centroids = kMeansQuantize(used, maxColors);
  const beads: DmcColor[] = [];
  for (const c of centroids) {
    const bead = nearestDmc(c, beadColors).color;
    if (!beads.some((b) => b.code === bead.code)) beads.push(bead);
  }
  const labs = beads.map((b) => b.lab);
  const symbols = assignSymbols(beads.length);
  const palette: PaletteEntry[] = beads.map((color, index) => ({
    index,
    color,
    symbol: symbols[index],
  }));
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      occupied[y]?.[x] ? nearestColorIndex(srgbToLab(pixels[y * width + x]), labs) : null,
    ),
  );
  // Drop bead colours no cell ended up nearest to, so the palette only lists what is used.
  const usedIndices = [...new Set(rows.flat().filter((c): c is number => c !== null))].sort(
    (a, b) => a - b,
  );
  const remap = new Map(usedIndices.map((old, i) => [old, i]));
  return {
    palette: usedIndices.map((old, i) => ({ ...palette[old], index: i, symbol: symbols[i] })),
    grid: encodeGrid(
      rows.map((row) => row.map((c) => (c === null ? null : (remap.get(c) ?? null)))),
    ),
  };
}

/** Area-average downscale (or nearest upscale) to exactly width x height. */
export function resample(img: RgbaImage, width: number, height: number): Rgb[] {
  const out: Rgb[] = [];
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * img.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * img.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / width));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * img.width + sx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
          n++;
        }
      }
      out.push({ r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) });
    }
  }
  return out;
}
