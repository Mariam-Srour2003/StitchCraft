import { hexToRgb } from '@hobbygrid/color';
import { EMPTY_CELL, type PaletteEntry } from '@hobbygrid/types';

import type { RgbaImage } from '@app/domain/image/image-ops';

/** How much bigger than 1 pixel per square the pixel-art PNG can be (#59). */
export type PixelArtScale = '1' | '4' | '8';
export const PIXEL_ART_SCALES: { value: PixelArtScale; label: string }[] = [
  { value: '1', label: '1×' },
  { value: '4', label: '4×' },
  { value: '8', label: '8×' },
];

/** Largest image side this export makes, so a big chart at 8× stays a sensible file. */
export const PIXEL_ART_MAX_SIDE = 4096;

/**
 * The chart as pixel art (#59): every square becomes a `scale` × `scale`
 * block of its colour, with hard edges, and empty squares are transparent.
 * At 1× it is one pixel per square, ready for a game sprite or a pixel-art
 * editor. The scale is lowered if the image would pass `PIXEL_ART_MAX_SIDE`.
 */
export function pixelArtImage(
  grid: readonly ArrayLike<number>[],
  width: number,
  height: number,
  palette: readonly PaletteEntry[],
  scale = 1,
): RgbaImage {
  const fit = Math.max(1, Math.floor(PIXEL_ART_MAX_SIDE / Math.max(width, height, 1)));
  const s = Math.max(1, Math.min(Math.floor(scale), fit));
  const outW = width * s;
  const outH = height * s;
  const data = new Uint8ClampedArray(outW * outH * 4);
  const colours = palette.map((entry) => hexToRgb(entry.color.hex));
  for (let y = 0; y < height; y++) {
    const row = grid[y];
    for (let x = 0; x < width; x++) {
      const value = row?.[x] ?? EMPTY_CELL;
      const rgb = value >= 0 ? colours[value] : undefined;
      if (!rgb) continue; // empty: stays transparent
      for (let dy = 0; dy < s; dy++) {
        let i = ((y * s + dy) * outW + x * s) * 4;
        for (let dx = 0; dx < s; dx++, i += 4) {
          data[i] = rgb.r;
          data[i + 1] = rgb.g;
          data[i + 2] = rgb.b;
          data[i + 3] = 255;
        }
      }
    }
  }
  return { width: outW, height: outH, data };
}

/** A safe file name for the download: "My sprite" → "my-sprite-pixels.png". */
export function pixelArtFileName(name: string, scale: number): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'pattern';
  return `${base}-pixels${scale > 1 ? `-${scale}x` : ''}.png`;
}
