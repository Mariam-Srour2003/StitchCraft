import sharp from 'sharp';

import type { CellLattice, Rgb } from '@hobbygrid/types';
import {
  hasLatticeOutline,
  isOffsetLattice,
  latticeExtent,
  latticeSampleSize,
  sampleLattice,
} from '@hobbygrid/types';

export interface StitchPixelsOptions {
  /** Stretch contrast, lift saturation and denoise before shrinking. */
  enhance?: boolean;
  /**
   * Pixel art: resize nearest-neighbour so hard edges stay hard and no
   * in-between colours appear, and skip the denoise (it would round off
   * single-pixel details).
   */
  pixelArt?: boolean;
}

export interface StitchPixels {
  /** One colour per cell, row by row. Transparent cells read as white. */
  pixels: Rgb[];
  /**
   * One flag per cell, 1 where the image is transparent (alpha below 50%):
   * those cells stay empty. Null when nothing is transparent - always for
   * photos, which have no alpha channel.
   */
  transparent: Uint8Array | null;
}

/** Below this alpha (of 255) a cell counts as transparent and stays empty. */
export const TRANSPARENT_BELOW = 128;

/**
 * Turns an image into exactly width x height pixels, one per stitch: applies
 * the EXIF orientation, optionally enhances, and resizes. Shared by the
 * converter and the image advisor so the advisor's preview is what a
 * conversion would really produce.
 *
 * Images with transparency are resized with their alpha (sharp premultiplies,
 * so the hidden background colour doesn't bleed into the edges), and cells
 * under half opacity are reported as transparent. Everything else - photos,
 * and images whose alpha channel is fully opaque - takes exactly the old
 * path: composite onto white, then resize.
 */
export async function stitchPixels(
  buffer: Buffer,
  width: number,
  height: number,
  options: StitchPixelsOptions = {},
): Promise<StitchPixels> {
  const meta = await sharp(buffer).metadata();
  if (meta.hasAlpha) {
    const withAlpha = await resizeWithAlpha(buffer, meta, width, height, options);
    if (withAlpha) return withAlpha;
  }

  // .rotate() with no angle applies the EXIF orientation, so a phone photo
  // stored sideways with an "rotate me" tag converts the right way up.
  const image = prepare(
    sharp(buffer).rotate().flatten({ background: '#ffffff' }),
    meta,
    width,
    height,
    options,
  );
  const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });

  const pixels: Rgb[] = new Array(width * height);
  const channels = info.channels;
  for (let i = 0; i < pixels.length; i++) {
    const offset = i * channels;
    pixels[i] = { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
  }
  return { pixels, transparent: null };
}

/** Enhance (optional) and resize, the same for both paths. */
function prepare(
  image: sharp.Sharp,
  meta: sharp.Metadata,
  width: number,
  height: number,
  { enhance = false, pixelArt = false }: StitchPixelsOptions,
): sharp.Sharp {
  if (enhance) {
    // Thread colours read duller than screen colours, and quantizing a
    // flat, washed-out photo wastes colours on near-identical greys.
    image = image.normalise({ lower: 1, upper: 99 }).modulate({ saturation: 1.15 });
    if (!pixelArt) {
      // EXIF orientations 5-8 swap width and height.
      const sideways = (meta.orientation ?? 1) >= 5;
      const sourceWidth = (sideways ? meta.height : meta.width) ?? width;
      const sourceHeight = (sideways ? meta.width : meta.height) ?? height;
      // Sensor/JPEG noise turns into confetti; a small median removes it
      // without softening edges. Only worth it when we're shrinking a lot.
      if (sourceWidth >= width * 3 && sourceHeight >= height * 3) image = image.median(3);
    }
  }
  return image.resize(width, height, { fit: 'fill', kernel: pixelArt ? 'nearest' : 'lanczos3' });
}

/**
 * The alpha path. Null when no cell comes out transparent, so an opaque PNG
 * converts exactly like a JPEG.
 */
async function resizeWithAlpha(
  buffer: Buffer,
  meta: sharp.Metadata,
  width: number,
  height: number,
  options: StitchPixelsOptions,
): Promise<StitchPixels | null> {
  const { data, info } = await prepare(sharp(buffer).rotate(), meta, width, height, options)
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const channels = info.channels;
  const pixels: Rgb[] = new Array(width * height);
  const transparent = new Uint8Array(width * height);
  let any = false;
  for (let i = 0; i < pixels.length; i++) {
    const offset = i * channels;
    if (data[offset + channels - 1] < TRANSPARENT_BELOW) {
      transparent[i] = 1;
      any = true;
      pixels[i] = { r: 255, g: 255, b: 255 };
    } else {
      pixels[i] = { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
    }
  }
  return any ? { pixels, transparent } : null;
}

/**
 * One pixel per cell for any lattice. On a square grid this is exactly
 * `stitchPixels`. On a staggered bead lattice the photo is resized to the
 * lattice's sampling raster (one pixel per half bead along the offset, cell
 * shape included) and each bead then takes the colour at its own centre; a
 * bead is transparent (empty) when both raster pixels it straddles are.
 * A hexagon or round pegboard has a fixed shape, so the photo is first
 * cropped (centred) to the board's proportions rather than stretched.
 */
export async function latticePixels(
  buffer: Buffer,
  width: number,
  height: number,
  lattice: CellLattice,
  options: StitchPixelsOptions = {},
): Promise<StitchPixels> {
  if (!isOffsetLattice(lattice)) return stitchPixels(buffer, width, height, options);
  if (hasLatticeOutline(lattice)) {
    const extent = latticeExtent(lattice, width, height);
    buffer = await cropToAspect(buffer, extent.width / extent.height);
  }
  const raster = latticeSampleSize(lattice, width, height);
  const sampled = await stitchPixels(buffer, raster.width, raster.height, options);
  const pixels = sampleLattice(sampled.pixels, lattice, width, height);
  let transparent: Uint8Array | null = null;
  if (sampled.transparent) {
    const mask = Array.from(sampled.transparent, (flag) => ({ r: flag ? 255 : 0, g: 0, b: 0 }));
    const cells = sampleLattice(mask, lattice, width, height);
    transparent = Uint8Array.from(cells, (cell) => (cell.r === 255 ? 1 : 0));
    if (!transparent.includes(1)) transparent = null;
  }
  return { pixels, transparent };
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
