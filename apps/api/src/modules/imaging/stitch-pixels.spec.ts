import sharp from 'sharp';

import { craftLattice } from '@hobbygrid/color';
import type { Rgb } from '@hobbygrid/types';
import { pegboardLattice, SQUARE_LATTICE } from '@hobbygrid/types';

import { cropToAspect, latticePixels, stitchPixels } from './stitch-pixels';

/** A size x size RGBA PNG: an opaque red square in the middle half, transparent around it. */
async function spriteOnTransparent(size: number, hidden = { r: 0, g: 0, b: 0 }): Promise<Buffer> {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x >= size / 4 && x < (size * 3) / 4 && y >= size / 4 && y < (size * 3) / 4;
      data.set(inside ? [220, 30, 30, 255] : [hidden.r, hidden.g, hidden.b, 0], (y * size + x) * 4);
    }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toBuffer();
}

/** Two-colour checkerboard of `cells` x `cells` squares, each `scale` px. */
async function checkerboard(cells: number, scale: number): Promise<Buffer> {
  const size = cells * scale;
  const data = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dark = (Math.floor(x / scale) + Math.floor(y / scale)) % 2 === 0;
      data.set(dark ? [20, 20, 120] : [250, 220, 60], (y * size + x) * 3);
    }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
}

describe('stitchPixels', () => {
  it('reports the transparent cells, keeping the opaque colours', async () => {
    const { pixels, transparent } = await stitchPixels(await spriteOnTransparent(64), 8, 8);
    expect(transparent).not.toBeNull();
    const flags = Array.from(transparent ?? []);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const inside = x >= 2 && x < 6 && y >= 2 && y < 6;
        expect(flags[y * 8 + x]).toBe(inside ? 0 : 1);
      }
    }
    // Cells at the square's edge are still red, not mixed with the
    // backdrop (only the resize's slight ringing).
    for (const i of [2 * 8 + 2, 3 * 8 + 3, 5 * 8 + 4]) {
      expect(Math.abs(pixels[i].r - 220)).toBeLessThanOrEqual(8);
      expect(pixels[i].g).toBeLessThanOrEqual(40);
      expect(pixels[i].b).toBeLessThanOrEqual(40);
    }
  });

  it('never lets the colour hidden under transparency bleed into the edges', async () => {
    const overBlack = await stitchPixels(await spriteOnTransparent(64), 6, 6);
    const overWhite = await stitchPixels(
      await spriteOnTransparent(64, { r: 255, g: 255, b: 255 }),
      6,
      6,
    );
    expect(overWhite).toEqual(overBlack);
  });

  it('counts a cell as transparent below half opacity', async () => {
    const image = (alpha: number) =>
      sharp({
        create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 0, b: 255, alpha } },
      })
        .png()
        .toBuffer();
    expect((await stitchPixels(await image(0.4), 2, 2)).transparent).toEqual(
      new Uint8Array([1, 1, 1, 1]),
    );
    expect((await stitchPixels(await image(0.6), 2, 2)).transparent).toBeNull();
  });

  it('has no mask for photos, or for images whose alpha is fully opaque', async () => {
    const jpeg = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 10, g: 120, b: 30 } },
    })
      .jpeg()
      .toBuffer();
    expect((await stitchPixels(jpeg, 5, 5)).transparent).toBeNull();

    const opaquePng = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 4,
        background: { r: 10, g: 120, b: 30, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const opaque = await stitchPixels(opaquePng, 5, 5);
    expect(opaque.transparent).toBeNull();
    const flattened = await sharp(opaquePng).removeAlpha().png().toBuffer();
    expect(opaque.pixels).toEqual((await stitchPixels(flattened, 5, 5)).pixels);
  });

  it('pixel art: a crisp nearest-neighbour resize with no in-between colours', async () => {
    const board = await checkerboard(8, 16);
    const crisp = await stitchPixels(board, 8, 8, { pixelArt: true });
    const colours = new Set(crisp.pixels.map((p) => `${p.r},${p.g},${p.b}`));
    expect([...colours].sort()).toEqual(['20,20,120', '250,220,60']);
    expect(crisp.pixels[0]).toEqual({ r: 20, g: 20, b: 120 });
    expect(crisp.pixels[1]).toEqual({ r: 250, g: 220, b: 60 });

    // At a size that cuts across squares, the smooth resize invents
    // in-between colours; nearest-neighbour never does.
    const smooth = await stitchPixels(board, 12, 12);
    const sharpEdged = await stitchPixels(board, 12, 12, { pixelArt: true });
    const count = (r: { pixels: { r: number; g: number; b: number }[] }) =>
      new Set(r.pixels.map((p) => `${p.r},${p.g},${p.b}`)).size;
    expect(count(smooth)).toBeGreaterThan(2);
    expect(count(sharpEdged)).toBe(2);
  });

  it('pixel art keeps transparency crisp too', async () => {
    const { transparent } = await stitchPixels(
      await spriteOnTransparent(64, { r: 255, g: 255, b: 255 }),
      4,
      4,
      { pixelArt: true },
    );
    expect(Array.from(transparent ?? [])).toEqual([1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1]);
  });
});

describe('#37 lattice pixels', () => {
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
      const { pixels } = await latticePixels(png, 8, 4, craftLattice('bead_weaving', 'peyote'));
      expect(rows(pixels, 8)).toEqual(['BWBWBWBW', 'BWBWBWBW', 'BWBWBWBW', 'BWBWBWBW']);
    });

    it('brick: one-bead stripes split the shifted rows half and half', async () => {
      // 8 beads + half a bead of stagger across 170 px: 20 px per bead, the photo's
      // last 10 px only reached by the shifted rows.
      const png = await stripes(170, 80, 20);
      const { pixels } = await latticePixels(png, 8, 4, craftLattice('bead_weaving', 'brick'));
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
      const { pixels } = await latticePixels(png, 21, 21, HEX);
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
});
