/** Width and height of a sprite, in its own pixels. */
export interface SpriteSize {
  width: number;
  height: number;
}

/**
 * Finds the original size of pixel art that was scaled up by a whole number
 * (e.g. a 16x16 sprite saved at 256x256, every 16x16 block one colour), so
 * the converter can make one cell per sprite pixel.
 *
 * `data` is interleaved pixels (`channels` per pixel: 3 for RGB, 4 for RGBA).
 * Pixels must match exactly - this is for lossless images such as PNG; a
 * JPEG's noise means no blocks are found. With an alpha channel, two
 * transparent pixels (alpha below half) count as the same whatever their
 * hidden colour.
 *
 * How: the block width is the greatest common divisor of the image width and
 * every x where a pixel differs from its left neighbour (in any row); the
 * block height likewise with the rows. Colour changes only ever happening on
 * block boundaries is exactly "every block is one colour". When one direction
 * never changes (horizontal stripes, say), it takes the other direction's
 * block size if that fits.
 *
 * Returns null when the image is not an upscale (blocks of 1 pixel) or is a
 * single colour.
 */
export function detectSpriteSize(
  data: ArrayLike<number>,
  width: number,
  height: number,
  channels: number,
): SpriteSize | null {
  if (width < 1 || height < 1 || data.length < width * height * channels) return null;
  const hasAlpha = channels === 2 || channels === 4;

  const same = (a: number, b: number): boolean => {
    const oa = a * channels;
    const ob = b * channels;
    if (hasAlpha) {
      const alphaA = data[oa + channels - 1] < 128;
      const alphaB = data[ob + channels - 1] < 128;
      if (alphaA || alphaB) return alphaA === alphaB;
    }
    for (let c = 0; c < channels; c++) if (data[oa + c] !== data[ob + c]) return false;
    return true;
  };

  // 0 means "no change seen yet"; gcd(0, n) = n.
  let blockW = 0;
  let blockH = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x > 0 && blockW !== 1 && !same(i, i - 1)) blockW = gcd(blockW, x);
      if (y > 0 && blockH !== 1 && !same(i, i - width)) blockH = gcd(blockH, y);
    }
    if (blockW === 1 && blockH === 1) return null;
  }

  if (blockW === 0 && blockH === 0) return null;
  blockW = blockW === 0 ? blockH : gcd(blockW, width);
  blockH = blockH === 0 ? blockW : gcd(blockH, height);
  if (width % blockW !== 0 || height % blockH !== 0) return null;
  if (blockW === 1 && blockH === 1) return null;
  return { width: width / blockW, height: height / blockH };
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}
