import type { AnalyzeImageParams, DmcColor, PaletteEntry } from '@hobbygrid/types';

import type { RgbaImage } from '@app/domain/image/image-ops';

import type { PreviewRequest, PreviewResponse } from './preview-protocol';

/** The parts of a Worker the client uses (a fake in tests). */
export interface PreviewWorker {
  postMessage(message: PreviewRequest, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<PreviewResponse>) => void) | null;
  onerror: ((event: Event) => void) | null;
  terminate(): void;
}

/** A preview ready to draw. */
export interface LivePreview {
  /** Grid size of the preview: the pattern's, or a smaller stand-in for big patterns. */
  width: number;
  height: number;
  rows: Int16Array[];
  palette: PaletteEntry[];
  /** Worker time (resize + conversion). */
  workerMs: number;
  /** From the request being sent to the answer arriving. */
  totalMs: number;
  /** A comparison's previews, one per colour count asked for. */
  variants?: { colorCount: number; rows: Int16Array[]; palette: PaletteEntry[] }[];
}

export interface LivePreviewListener {
  ready(preview: LivePreview): void;
  /** The worker failed (or could not start): stop using it. */
  failed(reason: string): void;
}

/**
 * Talks to the preview worker: sends the photo when it changes and a job
 * per request, and passes on only the answer to the latest request - an
 * older job finishing late is dropped, never shown over a newer one.
 */
export class LivePreviewClient {
  private latestJob = 0;
  private imageId = 0;
  private sentImage: RgbaImage | null = null;
  private sentAt = 0;

  constructor(
    private readonly worker: PreviewWorker,
    private readonly listener: LivePreviewListener,
    private readonly now: () => number = () => performance.now(),
  ) {
    worker.onmessage = (event) => this.receive(event.data);
    worker.onerror = () => this.listener.failed('The preview worker stopped.');
  }

  /**
   * Previews `image` (the photo as it will be converted) with these settings,
   * matching against `colorSet` when the user picked one of their colour sets.
   */
  request(
    image: RgbaImage,
    settings: AnalyzeImageParams,
    colorSet?: readonly DmcColor[],
    compareCounts?: readonly number[],
  ): void {
    if (image !== this.sentImage) {
      this.sentImage = image;
      // A copy, transferred: the component keeps its own pixels.
      const data = new Uint8ClampedArray(image.data);
      this.worker.postMessage(
        { type: 'image', imageId: ++this.imageId, width: image.width, height: image.height, data },
        [data.buffer],
      );
    }
    this.sentAt = this.now();
    this.worker.postMessage(
      {
        type: 'preview',
        jobId: ++this.latestJob,
        imageId: this.imageId,
        settings,
        ...(colorSet ? { colorSet } : {}),
        ...(compareCounts?.length ? { compareCounts } : {}),
      },
      [],
    );
  }

  /** Makes every job in flight out of date (e.g. the photo was closed). */
  cancel(): void {
    this.latestJob++;
    this.sentImage = null;
  }

  dispose(): void {
    this.cancel();
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
  }

  private receive(message: PreviewResponse): void {
    if (message.jobId !== this.latestJob) return; // out of date
    if (message.type === 'error') {
      this.listener.failed(message.message);
      return;
    }
    const { width, height, cells } = message;
    const toRows = (grid: Int16Array) =>
      Array.from({ length: height }, (_, y) => grid.subarray(y * width, (y + 1) * width));
    const rows = toRows(cells);
    this.listener.ready({
      ...(message.variants
        ? {
            variants: message.variants.map((v) => ({
              colorCount: v.colorCount,
              rows: toRows(v.cells),
              palette: v.palette,
            })),
          }
        : {}),
      width,
      height,
      rows,
      palette: message.palette,
      workerMs: Math.round(message.ms),
      totalMs: Math.round(this.now() - this.sentAt),
    });
  }
}
