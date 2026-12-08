import sharp from 'sharp';

import type { CellLattice, Rgb } from '@hobbygrid/types';
import {
  hasLatticeOutline,
  isOffsetLattice,
  latticeExtent,
  latticeSampleSize,
  sampleLattice,
} from '@hobbygrid/types';

/**
 * Turns a photo into exactly width x height pixels, one per stitch: applies
 * the EXIF orientation, composites transparency onto white, optionally
 * enhances, and resizes. Shared by the converter and the image advisor so the
 * advisor's preview is what a conversion would really produce.
 */
export async function stitchPixels(
  buffer: Buffer,
  width: number,
  height: number,
  enhance = false,
): Promise<Rgb[]> {
  // .rotate() with no angle applies the EXIF orientation, so a phone photo
  // stored sideways with an "rotate me" tag converts the right way up.
  let image = sharp(buffer).rotate().flatten({ background: '#ffffff' });
  if (enhance) {
    const meta = await sharp(buffer).metadata();
    // EXIF orientations 5-8 swap width and height.
    const sideways = (meta.orientation ?? 1) >= 5;
    const sourceWidth = (sideways ? meta.height : meta.width) ?? width;
    const sourceHeight = (sideways ? meta.width : meta.height) ?? height;
    // Thread colours read duller than screen colours, and quantizing a
    // flat, washed-out photo wastes colours on near-identical greys.
    image = image.normalise({ lower: 1, upper: 99 }).modulate({ saturation: 1.15 });
    // Sensor/JPEG noise turns into confetti; a small median removes it
    // without softening edges. Only worth it when we're shrinking a lot.
    if (sourceWidth >= width * 3 && sourceHeight >= height * 3) image = image.median(3);
  }
  const { data, info } = await image
    .resize(width, height, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels: Rgb[] = new Array(width * height);
  const channels = info.channels;
  for (let i = 0; i < pixels.length; i++) {
    const offset = i * channels;
    pixels[i] = { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
  }
  return pixels;
}

/**
 * One pixel per cell for any lattice. On a square grid this is exactly
 * `stitchPixels`. On a staggered bead lattice the photo is resized to the
 * lattice's sampling raster (one pixel per half bead along the offset, cell
 * shape included) and each bead then takes the colour at its own centre.
 * A hexagon or round pegboard has a fixed shape, so the photo is first
 * cropped (centred) to the board's proportions rather than stretched.
 */
export async function latticePixels(
  buffer: Buffer,
  width: number,
  height: number,
  lattice: CellLattice,
  enhance = false,
): Promise<Rgb[]> {
  if (!isOffsetLattice(lattice)) return stitchPixels(buffer, width, height, enhance);
  if (hasLatticeOutline(lattice)) {
    const extent = latticeExtent(lattice, width, height);
    buffer = await cropToAspect(buffer, extent.width / extent.height);
  }
  const raster = latticeSampleSize(lattice, width, height);
  const pixels = await stitchPixels(buffer, raster.width, raster.height, enhance);
  return sampleLattice(pixels, lattice, width, height);
}

/** The photo, upright, cropped about its centre to `aspect` (width / height). */
export async function cropToAspect(buffer: Buffer, aspect: number): Promise<Buffer> {
  const meta = await sharp(buffer).metadata();
  const sideways = (meta.orientation ?? 1) >= 5;
  const sourceWidth = (sideways ? meta.height : meta.width) ?? 1;
  const sourceHeight = (sideways ? meta.width : meta.height) ?? 1;
  let width = sourceWidth;
  let height = Math.round(sourceWidth / aspect);
  if (height > sourceHeight) {
    height = sourceHeight;
    width = Math.round(sourceHeight * aspect);
  }
  width = Math.max(1, Math.min(sourceWidth, width));
  height = Math.max(1, Math.min(sourceHeight, height));
  return sharp(buffer)
    .rotate()
    .extract({
      left: Math.floor((sourceWidth - width) / 2),
      top: Math.floor((sourceHeight - height) / 2),
      width,
      height,
    })
    .png()
    .toBuffer();
}
