import { detectSpriteSize } from './sprite-size';

type Px = [number, number, number] | [number, number, number, number];

/** Interleaved pixels for a sprite given as rows of letters, scaled by sx x sy. */
function upscale(rows: string[], colours: Record<string, Px>, sx: number, sy = sx) {
  const channels = Object.values(colours)[0].length;
  const width = rows[0].length * sx;
  const height = rows.length * sy;
  const data = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const colour = colours[rows[Math.floor(y / sy)][Math.floor(x / sx)]];
      data.set(colour, (y * width + x) * channels);
    }
  }
  return { data, width, height, channels };
}

const RGB: Record<string, Px> = { '.': [255, 255, 255], K: [0, 0, 0], R: [220, 30, 30] };
const SPRITE = ['.KK.', 'KRRK', 'KRRK', '.KK.'];

const detect = (img: ReturnType<typeof upscale>) =>
  detectSpriteSize(img.data, img.width, img.height, img.channels);

describe('detectSpriteSize', () => {
  it('finds the sprite behind an exact integer upscale', () => {
    expect(detect(upscale(SPRITE, RGB, 16))).toEqual({ width: 4, height: 4 });
    expect(detect(upscale(SPRITE, RGB, 3))).toEqual({ width: 4, height: 4 });
  });

  it('handles non-square sprites and different scales per axis', () => {
    expect(detect(upscale(['.KR', 'RK.'], RGB, 5))).toEqual({ width: 3, height: 2 });
    expect(detect(upscale(SPRITE, RGB, 4, 2))).toEqual({ width: 4, height: 4 });
  });

  it('finds the coarsest blocks when neighbouring sprite pixels share a colour', () => {
    // Every sprite pixel pair is the same colour, so the image is also a 2x
    // upscale of a 2x2 sprite: the smallest exact grid wins.
    expect(detect(upscale(['..KK', '..KK', 'RRKK', 'RRKK'], RGB, 8))).toEqual({
      width: 2,
      height: 2,
    });
  });

  it('borrows the block size across when one direction never changes', () => {
    // Horizontal stripes 8 px tall: nothing changes along a row.
    expect(detect(upscale(['.', 'K', 'R'], RGB, 8))).toEqual({ width: 1, height: 3 });
  });

  it('returns null for an image that is not an upscale', () => {
    expect(detect(upscale(SPRITE, RGB, 1))).toBeNull();
    // One stray pixel breaks the 16x16 grid.
    const img = upscale(SPRITE, RGB, 16);
    img.data.set([1, 2, 3], (5 * img.width + 7) * 3);
    expect(detect(img)).toBeNull();
  });

  it('returns null for a single colour, or blocks that do not fit the image', () => {
    expect(detect(upscale(['..', '..'], RGB, 4))).toBeNull();
    // 3 px wide image with a change at x=2: gcd(2, 3) = 1.
    expect(detectSpriteSize(new Uint8Array([0, 0, 0, 0, 0, 0, 9, 9, 9]), 3, 1, 3)).toBeNull();
    expect(detectSpriteSize(new Uint8Array(0), 0, 0, 3)).toBeNull();
  });

  it('treats all transparent pixels as one colour, whatever is hidden under them', () => {
    const colours: Record<string, Px> = {
      '.': [0, 0, 0, 0],
      ',': [255, 255, 255, 0],
      K: [0, 0, 0, 255],
      R: [220, 30, 30, 255],
    };
    const img = upscale(['.KK,', 'KRRK', 'KRRK', ',KK.'], colours, 8);
    expect(detect(img)).toEqual({ width: 4, height: 4 });
  });
});
