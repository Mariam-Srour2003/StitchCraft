import { beadColorsForConversion, findBeadCatalogue } from '@hobbygrid/color';
import { decodeGrid } from '@hobbygrid/types';

import type { RgbaImage } from '@app/domain/image/image-ops';

import { photoToPieceContent, resample } from './photo-to-piece';

/** Left half red, right half blue. */
function halves(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data.set(x < width / 2 ? [220, 30, 30, 255] : [30, 60, 220, 255], i);
    }
  }
  return { width, height, data };
}

describe('photoToPieceContent', () => {
  const colors = beadColorsForConversion(findBeadCatalogue('perler')!);

  it('averages a photo down to one colour per bead', () => {
    const pixels = resample(halves(40, 20), 4, 2);
    expect(pixels[0]).toEqual({ r: 220, g: 30, b: 30 });
    expect(pixels[3]).toEqual({ r: 30, g: 60, b: 220 });
  });

  it('fills only occupied cells with the nearest bead colours', () => {
    const occupied = [
      [true, true, true, true],
      [true, false, false, true],
    ];
    const content = photoToPieceContent(halves(40, 20), 4, 2, occupied, colors);
    expect(content.palette).toHaveLength(2);
    const rows = decodeGrid(content.grid, 4).map((r) => Array.from(r));
    expect(rows[1][1]).toBe(-1);
    expect(rows[1][2]).toBe(-1);
    const red = content.palette[rows[0][0]].color;
    const blue = content.palette[rows[0][3]].color;
    expect(red.rgb.r).toBeGreaterThan(red.rgb.b);
    expect(blue.rgb.b).toBeGreaterThan(blue.rgb.r);
    expect(content.palette.map((p) => p.index)).toEqual([0, 1]);
    for (const entry of content.palette) expect(colors).toContain(entry.color);
  });

  it('crops the centre of a wide photo to the piece shape', () => {
    // A 2:1 photo on a square piece keeps the middle half: left of it red, right blue.
    const content = photoToPieceContent(
      halves(80, 40),
      2,
      2,
      [
        [true, true],
        [true, true],
      ],
      colors,
    );
    const rows = decodeGrid(content.grid, 2).map((r) => Array.from(r));
    expect(rows[0][0]).not.toBe(rows[0][1]);
  });
});
