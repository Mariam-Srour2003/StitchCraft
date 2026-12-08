import type { PreviewWorker } from './live-preview-client';

/**
 * Starts the preview worker, or returns null where the browser can't run it
 * (no module workers, OffscreenCanvas or createImageBitmap): the converter
 * then keeps using the server's photo-check preview.
 *
 * Kept in its own file because `import.meta.url` (which the Angular builder
 * needs to find and bundle the worker) can't be compiled by the unit tests.
 */
export function createPreviewWorker(): PreviewWorker | null {
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    return null;
  }
  try {
    return new Worker(new URL('./conversion.worker', import.meta.url), {
      type: 'module',
    }) as PreviewWorker;
  } catch {
    return null;
  }
}
