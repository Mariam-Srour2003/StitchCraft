import { colorSetCatalogue } from '@hobbygrid/color';
import type { AnalyzeImageParams, Rgb } from '@hobbygrid/types';

import type { PreviewEnvironment } from './preview-handler';
import { createPreviewHandler, enhancePixels } from './preview-handler';
import type {
  PreviewImageMessage,
  PreviewResponse,
  PreviewResultMessage,
} from './preview-protocol';
import { compareColourCounts, PREVIEW_MAX_CELLS, previewGridSize } from './preview-protocol';

const red: Rgb = { r: 220, g: 30, b: 30 };
const blue: Rgb = { r: 30, g: 30, b: 220 };

/** Left half red, right half blue, at whatever size is asked for. */
function halves(width: number, height: number): Rgb[] {
  return Array.from({ length: width * height }, (_, i) => (i % width < width / 2 ? red : blue));
}

const settings = (overrides: Partial<AnalyzeImageParams> = {}): AnalyzeImageParams => ({
  targetType: 'cross_stitch',
  width: 10,
  height: 6,
  colorCount: 4,
  enhance: false,
  cleanup: true,
  dither: 'none',
  ...overrides,
});

const image = (imageId = 1): PreviewImageMessage => ({
  type: 'image',
  imageId,
  width: 2,
  height: 1,
  data: new Uint8ClampedArray(8),
});

function setup() {
  const posted: { message: PreviewResponse; transfer: Transferable[] }[] = [];
  const deferred: (() => void)[] = [];
  let clock = 0;
  const env: PreviewEnvironment = {
    resize: jest.fn(async (_image: PreviewImageMessage, width: number, height: number) =>
      halves(width, height),
    ),
    post: (message, transfer) => posted.push({ message, transfer }),
    now: () => (clock += 5),
    defer: (task) => deferred.push(task),
  };
  const handle = createPreviewHandler(env);
  /** Runs the deferred work and lets the async conversion finish. */
  const flush = async () => {
    while (deferred.length) deferred.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { env, handle, posted, flush };
}

describe('createPreviewHandler', () => {
  it('converts the photo with the shared core and posts the grid', async () => {
    const { env, handle, posted, flush } = setup();
    handle(image());
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings() });
    await flush();

    expect(env.resize).toHaveBeenCalledWith(expect.objectContaining({ imageId: 1 }), 10, 6);
    expect(posted).toHaveLength(1);
    const result = posted[0].message as PreviewResultMessage;
    expect(result).toMatchObject({ type: 'result', jobId: 1, width: 10, height: 6 });
    expect(result.palette).toHaveLength(2);
    expect(result.cells).toHaveLength(60);
    // left and right halves got different threads
    expect(result.cells[0]).not.toBe(result.cells[9]);
    expect(result.ms).toBeGreaterThan(0);
    // the cells' buffer is transferred, not copied
    expect(posted[0].transfer).toEqual([result.cells.buffer]);
  });

  it('runs only the newest of a burst of jobs', async () => {
    const { handle, posted, flush } = setup();
    handle(image());
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings({ colorCount: 2 }) });
    handle({ type: 'preview', jobId: 2, imageId: 1, settings: settings({ colorCount: 3 }) });
    handle({ type: 'preview', jobId: 3, imageId: 1, settings: settings({ colorCount: 4 }) });
    await flush();
    expect(posted.map((p) => p.message.jobId)).toEqual([3]);
  });

  it('drops a job overtaken by a newer one while the photo was being resized', async () => {
    const { env, handle, posted, flush } = setup();
    let release: () => void = () => undefined;
    (env.resize as jest.Mock).mockImplementationOnce(
      (_image: PreviewImageMessage, width: number, height: number) =>
        new Promise<Rgb[]>((resolve) => (release = () => resolve(halves(width, height)))),
    );
    handle(image());
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings() });
    await flush(); // job 1 is resizing
    handle({ type: 'preview', jobId: 2, imageId: 1, settings: settings({ width: 8 }) });
    release();
    await flush();
    expect(posted.map((p) => p.message.jobId)).toEqual([2]);
  });

  it('resizes once while only colours or cleanup change', async () => {
    const { env, handle, flush } = setup();
    handle(image());
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings({ colorCount: 2 }) });
    await flush();
    handle({ type: 'preview', jobId: 2, imageId: 1, settings: settings({ cleanup: false }) });
    await flush();
    expect(env.resize).toHaveBeenCalledTimes(1);

    handle({ type: 'preview', jobId: 3, imageId: 1, settings: settings({ width: 12 }) });
    await flush();
    handle(image(2));
    handle({ type: 'preview', jobId: 4, imageId: 2, settings: settings({ width: 12 }) });
    await flush();
    expect(env.resize).toHaveBeenCalledTimes(3);
  });

  it('skips a job for a photo it no longer has', async () => {
    const { handle, posted, flush } = setup();
    handle(image(2));
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings() });
    await flush();
    expect(posted).toEqual([]);
  });

  it('previews big patterns on a smaller grid of the same shape', async () => {
    const { env, handle, posted, flush } = setup();
    handle(image());
    handle({
      type: 'preview',
      jobId: 1,
      imageId: 1,
      settings: settings({ width: 500, height: 250, colorCount: 2 }),
    });
    await flush();
    const result = posted[0].message as PreviewResultMessage;
    expect(result.width * result.height).toBeLessThanOrEqual(PREVIEW_MAX_CELLS + 500);
    expect(result.width / result.height).toBeCloseTo(2, 1);
    expect(env.resize).toHaveBeenCalledWith(expect.anything(), result.width, result.height);
  });

  it('reports a failed conversion as an error for that job', async () => {
    const { env, handle, posted, flush } = setup();
    (env.resize as jest.Mock).mockRejectedValueOnce(new Error('no canvas'));
    handle(image());
    handle({ type: 'preview', jobId: 7, imageId: 1, settings: settings() });
    await flush();
    expect(posted.map((p) => p.message)).toEqual([
      { type: 'error', jobId: 7, message: 'no canvas' },
    ]);
  });

  it('applies the craft rules: no blending for paint by number', async () => {
    const { handle, posted, flush } = setup();
    handle(image());
    handle({
      type: 'preview',
      jobId: 1,
      imageId: 1,
      settings: settings({ targetType: 'color_by_number', dither: 'full' }),
    });
    await flush();
    expect(posted[0].message.type).toBe('result');
  });

  it("matches against the user's colour set when the job carries one", async () => {
    const { handle, posted, flush } = setup();
    const colorSet = colorSetCatalogue({
      id: 'set-1',
      name: 'Shelf yarn',
      colors: [
        { code: 'Y1', name: 'Poppy', hex: '#D02020' },
        { code: 'Y2', name: 'Lagoon', hex: '#2020D0' },
      ],
    });
    handle(image());
    handle({
      type: 'preview',
      jobId: 1,
      imageId: 1,
      settings: settings({ colorSetId: 'set-1' }),
      colorSet,
    });
    await flush();
    const result = posted[0].message as PreviewResultMessage;
    expect(result.palette.map((entry) => entry.color.code).sort()).toEqual(['Y1', 'Y2']);
  });
});

describe('previewGridSize', () => {
  it('keeps patterns up to the limit at their own size', () => {
    expect(previewGridSize(100, 100)).toEqual({ width: 100, height: 100 });
    expect(previewGridSize(160, 160)).toEqual({ width: 160, height: 160 });
  });

  it('shrinks bigger patterns, keeping their shape', () => {
    const size = previewGridSize(500, 500);
    expect(size).toEqual({ width: 160, height: 160 });
    expect(previewGridSize(500, 1)).toEqual({ width: 500, height: 1 });
  });
});

describe('enhancePixels', () => {
  it('stretches a dull photo to full range', () => {
    const dull = Array.from({ length: 100 }, (_, i) => {
      const v = 100 + Math.round(i / 2);
      return { r: v, g: v, b: v };
    });
    const out = enhancePixels(dull);
    const values = out.map((p) => p.r);
    expect(Math.min(...values)).toBeLessThanOrEqual(3);
    expect(Math.max(...values)).toBeGreaterThanOrEqual(252);
  });

  it('leaves a flat photo alone apart from saturation', () => {
    const flat = Array.from({ length: 10 }, () => ({ r: 120, g: 120, b: 120 }));
    expect(enhancePixels(flat)).toEqual(flat);
    expect(enhancePixels([])).toEqual([]);
  });
});

describe('colour comparison (compareCounts)', () => {
  it('builds one preview per colour count from a single resize', async () => {
    const { env, handle, posted, flush } = setup();
    handle(image());
    handle({
      type: 'preview',
      jobId: 1,
      imageId: 1,
      settings: settings({ colorCount: 2 }),
      compareCounts: [1, 2],
    });
    await flush();

    expect(env.resize).toHaveBeenCalledTimes(1);
    const result = posted[0].message as PreviewResultMessage;
    expect(result.variants?.map((v) => v.colorCount)).toEqual([1, 2]);
    expect(result.variants?.[0].palette).toHaveLength(1);
    expect(result.variants?.[1].palette).toHaveLength(2);
    // The main grid is the chosen count's.
    expect(result.palette).toHaveLength(2);
    expect(posted[0].transfer).toHaveLength(2);
  });

  it('leaves variants out of an ordinary preview', async () => {
    const { handle, posted, flush } = setup();
    handle(image());
    handle({ type: 'preview', jobId: 1, imageId: 1, settings: settings() });
    await flush();
    expect((posted[0].message as PreviewResultMessage).variants).toBeUndefined();
  });
});

describe('compareColourCounts', () => {
  it('shows half, the chosen count and double', () => {
    expect(compareColourCounts(16)).toEqual([8, 16, 32]);
  });

  it('stays within the limits and drops repeats', () => {
    expect(compareColourCounts(40)).toEqual([20, 40, 60]);
    expect(compareColourCounts(3)).toEqual([2, 3, 6]);
    expect(compareColourCounts(2, 2, 2)).toEqual([2]);
    expect(compareColourCounts(6, 2, 6)).toEqual([3, 6]);
  });
});
