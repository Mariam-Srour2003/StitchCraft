/// <reference lib="webworker" />
import type { Rgb } from '@hobbygrid/types';

import { createPreviewHandler } from './preview-handler';
import type { PreviewImageMessage, PreviewRequest } from './preview-protocol';

/**
 * The converter's live preview: resizes the photo with OffscreenCanvas and
 * runs the shared conversion core off the main thread. The logic lives in
 * createPreviewHandler (tested without a Worker); this file only wires it to
 * the browser.
 */

/** The decoded photo, kept while settings change so only the resize repeats. */
let bitmap: { image: PreviewImageMessage; bitmap: ImageBitmap } | null = null;

async function resize(image: PreviewImageMessage, width: number, height: number): Promise<Rgb[]> {
  if (bitmap?.image !== image) {
    bitmap?.bitmap.close();
    const data = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    bitmap = { image, bitmap: await createImageBitmap(data) };
  }
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('OffscreenCanvas 2D is not available');
  // Transparent areas convert as white, as on the server.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap.bitmap, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const pixels: Rgb[] = new Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = { r: data[i * 4], g: data[i * 4 + 1], b: data[i * 4 + 2] };
  }
  return pixels;
}

const handle = createPreviewHandler({
  resize,
  post: (message, transfer) => postMessage(message, transfer),
  now: () => performance.now(),
  defer: (task) => setTimeout(task, 0),
});

addEventListener('message', (event: MessageEvent<PreviewRequest>) => handle(event.data));
