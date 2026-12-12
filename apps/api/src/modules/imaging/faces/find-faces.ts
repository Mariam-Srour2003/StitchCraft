import sharp from 'sharp';

import type { RelativeBox } from '@hobbygrid/types';

import cascadeJson from './frontalface-alt2.json';
import type { Box, HaarCascade } from './haar-cascade';
import { detectMultiScale, toGray } from './haar-cascade';

const FACE_CASCADE = cascadeJson as unknown as HaarCascade;

/**
 * Faces are searched for on a copy this big (long side). The detector's
 * smallest window is 20 px, so faces under ~3% of the photo's long side are
 * missed - by then they'd be a stitch or two in any pattern anyway.
 */
const FACE_SEARCH_SIZE = 640;

/**
 * Finds faces in a photo, as boxes relative to its (EXIF-oriented) size.
 * Shared by the image advisor and the converter's subject weighting, so the
 * advisor reports exactly the faces a conversion will focus on.
 */
export async function findFaces(buffer: Buffer): Promise<RelativeBox[]> {
  // .rotate() applies EXIF orientation, matching the conversion pipeline.
  const oriented = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).toBuffer();
  const { width: sourceWidth = 1, height: sourceHeight = 1 } = await sharp(oriented).metadata();
  return findFacesInOriented(oriented, sourceWidth, sourceHeight);
}

/** findFaces for a buffer that is already upright and flattened, of known size. */
export async function findFacesInOriented(
  oriented: Buffer,
  sourceWidth: number,
  sourceHeight: number,
): Promise<RelativeBox[]> {
  const scale = Math.min(1, FACE_SEARCH_SIZE / Math.max(sourceWidth, sourceHeight));
  const { data, info } = await sharp(oriented)
    .resize(
      Math.max(1, Math.round(sourceWidth * scale)),
      Math.max(1, Math.round(sourceHeight * scale)),
      { fit: 'fill' },
    )
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  if (width < 24 || height < 24) return [];
  const gray = toGray(data, width, height, channels);
  return detectMultiScale(FACE_CASCADE, gray, { minNeighbors: 3 }).map((box: Box) => ({
    x: box.x / width,
    y: box.y / height,
    width: box.width / width,
    height: box.height / height,
  }));
}
