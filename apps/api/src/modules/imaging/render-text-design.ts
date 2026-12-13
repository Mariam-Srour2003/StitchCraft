import sharp from 'sharp';

import type { TextDesign, TextDesignGrid } from '@hobbygrid/types';

const HEX = /^#([0-9a-f]{6})$/i;

/**
 * Turns the AI service's grid into a PNG, one pixel per cell. The service
 * already checked the grid; this re-checks the parts that would make a
 * wrong picture (sizes, keys, colours) rather than trusting another process.
 */
export async function renderTextDesign(grid: TextDesignGrid): Promise<TextDesign> {
  const { width, height } = grid;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('AI design has no size');
  }
  if (grid.rows.length !== height || grid.rows.some((row) => [...row].length !== width)) {
    throw new Error('AI design rows do not match its size');
  }
  const colours = new Map<string, [number, number, number]>();
  for (const colour of grid.palette) {
    const match = HEX.exec(colour.hex);
    if (!match || colour.key.length !== 1)
      throw new Error(`AI design colour is not valid: ${colour.hex}`);
    const n = parseInt(match[1], 16);
    colours.set(colour.key, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }

  const pixels = Buffer.alloc(width * height * 3);
  grid.rows.forEach((row, y) => {
    [...row].forEach((key, x) => {
      const rgb = colours.get(key);
      if (!rgb) throw new Error(`AI design uses an unknown colour key: ${key}`);
      pixels.set(rgb, (y * width + x) * 3);
    });
  });
  const png = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  return {
    title: grid.title,
    width,
    height,
    colors: grid.palette.map(({ key, hex, name }) => ({ key, hex: hex.toUpperCase(), name })),
    pngBase64: png.toString('base64'),
  };
}
