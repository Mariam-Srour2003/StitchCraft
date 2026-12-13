import type { PaletteEntry } from '@hobbygrid/types';

import { PIXEL_ART_MAX_SIDE, pixelArtFileName, pixelArtImage } from './pixel-art';

const palette = [
  { color: { hex: '#ff0000' } },
  { color: { hex: '#0000ff' } },
] as unknown as PaletteEntry[];

describe('pixelArtImage', () => {
  it('makes one pixel per square, empty squares transparent', () => {
    const img = pixelArtImage([Int16Array.from([0, -1]), Int16Array.from([1, 0])], 2, 2, palette);
    expect(img.width).toBe(2);
    expect(img.height).toBe(2);
    expect(Array.from(img.data.slice(0, 8))).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
    expect(Array.from(img.data.slice(8, 12))).toEqual([0, 0, 255, 255]);
  });

  it('scales each square up to a hard-edged block', () => {
    const img = pixelArtImage([Int16Array.from([0, 1])], 2, 1, palette, 4);
    expect(img.width).toBe(8);
    expect(img.height).toBe(4);
    const px = (x: number, y: number) =>
      Array.from(img.data.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
    expect(px(3, 3)).toEqual([255, 0, 0, 255]);
    expect(px(4, 0)).toEqual([0, 0, 255, 255]);
  });

  it('lowers the scale so the image stays within the size limit', () => {
    const wide = PIXEL_ART_MAX_SIDE / 2;
    const img = pixelArtImage([new Int16Array(wide)], wide, 1, palette, 8);
    expect(img.width).toBe(PIXEL_ART_MAX_SIDE);
  });
});

describe('pixelArtFileName', () => {
  it('slugs the pattern name and notes the scale', () => {
    expect(pixelArtFileName('My Sprite!', 1)).toBe('my-sprite-pixels.png');
    expect(pixelArtFileName('', 4)).toBe('pattern-pixels-4x.png');
  });
});
