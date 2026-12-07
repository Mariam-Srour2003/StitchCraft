import sharp from 'sharp';

import { craftLattice } from '@hobbygrid/color';
import type { Rgb } from '@hobbygrid/types';
import { SQUARE_LATTICE } from '@hobbygrid/types';

import { latticePixels, stitchPixels } from './stitch-pixels';

/** A PNG of black and white vertical stripes, `stripe` px wide. */
async function stripes(width: number, height: number, stripe: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.floor(x / stripe) % 2 === 0 ? 0 : 255;
      data.fill(v, (y * width + x) * 3, (y * width + x) * 3 + 3);
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

const tone = (p: Rgb) => (p.r < 40 ? 'B' : p.r > 215 ? 'W' : 'g');
const rows = (pixels: Rgb[], width: number) =>
  Array.from({ length: pixels.length / width }, (_, y) =>
    pixels
      .slice(y * width, (y + 1) * width)
      .map(tone)
      .join(''),
  );

describe('latticePixels', () => {
  it('square lattice: exactly stitchPixels (existing crafts unchanged)', async () => {
    const png = await stripes(80, 40, 10);
    expect(await latticePixels(png, 8, 4, SQUARE_LATTICE)).toEqual(await stitchPixels(png, 8, 4));
  });

  it('peyote: one-bead stripes keep every column solid', async () => {
    // 8 columns of 1.3 mm beads over a 160 px wide photo: 20 px per bead.
    const png = await stripes(160, 120, 20);
    const pixels = await latticePixels(png, 8, 4, craftLattice('bead_weaving', 'peyote'));
    expect(rows(pixels, 8)).toEqual(['BWBWBWBW', 'BWBWBWBW', 'BWBWBWBW', 'BWBWBWBW']);
  });

  it('brick: one-bead stripes split the shifted rows half and half', async () => {
    // 8 beads + half a bead of stagger across 170 px: 20 px per bead, the photo's
    // last 10 px only reached by the shifted rows.
    const png = await stripes(170, 80, 20);
    const pixels = await latticePixels(png, 8, 4, craftLattice('bead_weaving', 'brick'));
    const [even, odd, even2] = rows(pixels, 8);
    expect(even).toBe('BWBWBWBW');
    expect(even2).toBe('BWBWBWBW');
    expect(odd).toBe('gggggggg');
  });
});
