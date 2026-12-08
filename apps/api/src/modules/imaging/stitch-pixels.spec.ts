import sharp from 'sharp';

import { craftLattice } from '@hobbygrid/color';
import type { Rgb } from '@hobbygrid/types';
import { pegboardLattice, SQUARE_LATTICE } from '@hobbygrid/types';

import { cropToAspect, latticePixels, stitchPixels } from './stitch-pixels';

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

/** A PNG of a black disc on white. */
async function disc(size: number, radius: number): Promise<Buffer> {
  const data = Buffer.alloc(size * size * 3, 255);
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if ((x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2 <= radius * radius) {
        data.fill(0, (y * size + x) * 3, (y * size + x) * 3 + 3);
      }
    }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
}

describe('latticePixels on a hexagon pegboard', () => {
  const HEX = pegboardLattice('hexagon');

  it('crops the photo to the board instead of stretching it', async () => {
    const cropped = await cropToAspect(await stripes(400, 400, 10), 2);
    const meta = await sharp(cropped).metadata();
    expect([meta.width, meta.height]).toEqual([400, 200]);
  });

  it('samples rows sqrt(3)/2 apart, so a round disc stays round', async () => {
    // 21 pegs across: the board is 21.5 pegs wide and 21 x 0.866 = 18.2 tall,
    // so a 400 px square photo is cropped to 400 x 338 and a 300 px disc is
    // about 16 pegs across.
    const png = await disc(400, 150);
    const pixels = await latticePixels(png, 21, 21, HEX);
    const picture = rows(pixels, 21);
    const across = [...picture[10]].filter((c) => c === 'B').length;
    const down = picture.filter((row) => row[10] === 'B').length;
    expect(across).toBeGreaterThanOrEqual(15);
    expect(across).toBeLessThanOrEqual(17);
    // the same disc measured down the middle: rows are 0.866 pegs apart
    expect((down * Math.sqrt(3)) / 2).toBeGreaterThan(across - 1.5);
    expect((down * Math.sqrt(3)) / 2).toBeLessThan(across + 1.5);
    expect(down).toBeGreaterThan(across); // with square rows it would be equal
  });
});
