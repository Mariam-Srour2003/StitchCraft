import { buildGridFromPixels, conversionOptions } from '@hobbygrid/color';
import type { Rgb } from '@hobbygrid/types';
import { decodeGrid } from '@hobbygrid/types';

import type {
  PreviewImageMessage,
  PreviewJobMessage,
  PreviewRequest,
  PreviewResponse,
  PreviewVariant,
} from './preview-protocol';
import { MAX_COMPARE_COUNTS, previewGridSize } from './preview-protocol';

/** What the handler needs from its surroundings; a worker supplies the real ones. */
export interface PreviewEnvironment {
  /** The photo resized to exactly width x height, transparency on white. */
  resize(image: PreviewImageMessage, width: number, height: number): Promise<Rgb[]>;
  post(message: PreviewResponse, transfer: Transferable[]): void;
  now(): number;
  /** Runs `task` after the messages already queued (setTimeout 0 in a worker). */
  defer(task: () => void): void;
}

/**
 * The preview worker's logic, without the Worker: takes the converter's
 * messages and posts back pattern previews built by the shared conversion
 * core (the same code the API runs).
 *
 * Only the newest job runs: jobs are picked up after the queued messages,
 * and a job overtaken by a newer one while its photo was being resized is
 * dropped, so a burst of slider moves costs one conversion, not one each.
 */
export function createPreviewHandler(env: PreviewEnvironment): (message: PreviewRequest) => void {
  let image: PreviewImageMessage | null = null;
  let pending: PreviewJobMessage | null = null;
  let running = false;
  /** The last resize, reused while only colours or cleanup change. */
  let resized: { image: PreviewImageMessage; width: number; height: number; pixels: Rgb[] } | null =
    null;

  async function pixelsFor(source: PreviewImageMessage, width: number, height: number) {
    if (resized?.image !== source || resized.width !== width || resized.height !== height) {
      resized = { image: source, width, height, pixels: await env.resize(source, width, height) };
    }
    return resized.pixels;
  }

  async function run(): Promise<void> {
    while (pending) {
      const job = pending;
      pending = null;
      const source = image;
      // The photo changed after this job was sent; a newer job is on its way.
      if (!source || source.imageId !== job.imageId) continue;
      try {
        const started = env.now();
        const { settings } = job;
        const size = previewGridSize(settings.width, settings.height);
        const resizedPixels = await pixelsFor(source, size.width, size.height);
        if (pending) continue; // overtaken while resizing
        const pixels = settings.enhance ? enhancePixels(resizedPixels) : resizedPixels;
        const build = (colorCount: number): PreviewVariant => {
          const result = buildGridFromPixels(
            pixels,
            size.width,
            size.height,
            colorCount,
            conversionOptions(
              { ...settings, colorCount, colorSet: job.colorSet },
              settings.width * settings.height,
              size.width * size.height,
            ),
          );
          const cells = new Int16Array(size.width * size.height);
          decodeGrid(result.grid, size.width).forEach((row, y) => cells.set(row, y * size.width));
          return { colorCount, palette: result.palette, cells };
        };
        const counts = job.compareCounts?.slice(0, MAX_COMPARE_COUNTS) ?? [];
        const variants: PreviewVariant[] = [];
        for (const count of counts) {
          variants.push(build(count));
          if (pending) break; // overtaken: the newer job will be answered instead
        }
        if (pending) continue;
        const main =
          variants.find((v) => v.colorCount === settings.colorCount) ??
          variants[0] ??
          build(settings.colorCount);
        const buffers = new Set<ArrayBuffer>([main.cells.buffer as ArrayBuffer]);
        for (const v of variants) buffers.add(v.cells.buffer as ArrayBuffer);
        env.post(
          {
            type: 'result',
            jobId: job.jobId,
            width: size.width,
            height: size.height,
            palette: main.palette,
            cells: main.cells,
            ms: env.now() - started,
            ...(counts.length > 0 ? { variants } : {}),
          },
          [...buffers],
        );
      } catch (error) {
        env.post(
          {
            type: 'error',
            jobId: job.jobId,
            message: error instanceof Error ? error.message : String(error),
          },
          [],
        );
      }
    }
    running = false;
  }

  return (message) => {
    if (message.type === 'image') {
      image = message;
      return;
    }
    pending = message;
    if (!running) {
      running = true;
      env.defer(() => void run());
    }
  };
}

/**
 * A browser stand-in for the server's auto-enhance (sharp's normalise +
 * saturation boost): stretches brightness so the darkest and brightest 1%
 * reach black and white, then lifts saturation by 15%. Close, not identical -
 * the server conversion stays the source of truth.
 */
export function enhancePixels(pixels: readonly Rgb[]): Rgb[] {
  if (pixels.length === 0) return [];
  const luma = (p: Rgb) => 0.299 * p.r + 0.587 * p.g + 0.114 * p.b;
  const histogram = new Uint32Array(256);
  for (const p of pixels) histogram[Math.round(luma(p))]++;
  const percentile = (share: number) => {
    const target = share * pixels.length;
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += histogram[v];
      if (seen >= target) return v;
    }
    return 255;
  };
  const lo = percentile(0.01);
  const hi = percentile(0.99);
  const scale = hi - lo >= 1 ? 255 / (hi - lo) : 1;
  const offset = hi - lo >= 1 ? lo : 0;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const saturation = 1.15;
  return pixels.map((p) => {
    const r = (p.r - offset) * scale;
    const g = (p.g - offset) * scale;
    const b = (p.b - offset) * scale;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    return {
      r: clamp(l + (r - l) * saturation),
      g: clamp(l + (g - l) * saturation),
      b: clamp(l + (b - l) * saturation),
    };
  });
}
