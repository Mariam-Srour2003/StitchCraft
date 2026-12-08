import type { AnalyzeImageParams } from '@hobbygrid/types';

import type { RgbaImage } from '@app/domain/image/image-ops';

import type { LivePreviewListener, PreviewWorker } from './live-preview-client';
import { LivePreviewClient } from './live-preview-client';
import type { PreviewRequest, PreviewResponse } from './preview-protocol';

class FakeWorker implements PreviewWorker {
  readonly sent: { message: PreviewRequest; transfer: Transferable[] }[] = [];
  onmessage: ((event: MessageEvent<PreviewResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  terminated = false;
  postMessage(message: PreviewRequest, transfer: Transferable[]): void {
    this.sent.push({ message, transfer });
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(message: PreviewResponse): void {
    this.onmessage?.({ data: message } as MessageEvent<PreviewResponse>);
  }
}

const settings: AnalyzeImageParams = {
  targetType: 'cross_stitch',
  width: 2,
  height: 2,
  colorCount: 4,
};

const photo = (): RgbaImage => ({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(9) });

const result = (jobId: number): PreviewResponse => ({
  type: 'result',
  jobId,
  width: 2,
  height: 2,
  palette: [],
  cells: new Int16Array([0, 1, 1, 0]),
  ms: 12.4,
});

describe('LivePreviewClient', () => {
  let worker: FakeWorker;
  let listener: { ready: jest.Mock; failed: jest.Mock };
  let client: LivePreviewClient;
  let clock: number;

  beforeEach(() => {
    worker = new FakeWorker();
    listener = { ready: jest.fn(), failed: jest.fn() };
    clock = 1000;
    client = new LivePreviewClient(worker, listener as LivePreviewListener, () => clock);
  });

  it('sends the photo once (as a transferred copy) and a job per request', () => {
    const image = photo();
    client.request(image, settings);
    client.request(image, { ...settings, colorCount: 8 });
    expect(worker.sent.map((s) => s.message.type)).toEqual(['image', 'preview', 'preview']);
    const sentImage = worker.sent[0];
    expect(sentImage.transfer).toHaveLength(1);
    expect(sentImage.message).toMatchObject({ imageId: 1, width: 2, height: 2 });
    expect(image.data[0]).toBe(9); // the component's pixels are untouched
    expect(worker.sent[2].message).toEqual({
      type: 'preview',
      jobId: 2,
      imageId: 1,
      settings: { ...settings, colorCount: 8 },
    });

    client.request(photo(), settings); // an edited photo is a new image
    expect(worker.sent[3].message).toMatchObject({ type: 'image', imageId: 2 });
    expect(worker.sent[4].message).toMatchObject({ type: 'preview', jobId: 3, imageId: 2 });
  });

  it('passes on the latest answer as rows, with the time it took', () => {
    client.request(photo(), settings);
    clock += 80;
    worker.reply(result(1));
    expect(listener.ready).toHaveBeenCalledTimes(1);
    const preview = listener.ready.mock.calls[0][0];
    expect(preview.rows.map((r: Int16Array) => Array.from(r))).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(preview).toMatchObject({ width: 2, height: 2, workerMs: 12, totalMs: 80 });
  });

  it('ignores an answer to an older request', () => {
    const image = photo();
    client.request(image, settings);
    client.request(image, { ...settings, colorCount: 8 });
    worker.reply(result(1));
    expect(listener.ready).not.toHaveBeenCalled();
    worker.reply(result(2));
    expect(listener.ready).toHaveBeenCalledTimes(1);
  });

  it('ignores answers after cancel, and sends the photo again next time', () => {
    const image = photo();
    client.request(image, settings);
    client.cancel();
    worker.reply(result(1));
    expect(listener.ready).not.toHaveBeenCalled();
    client.request(image, settings);
    expect(worker.sent.filter((s) => s.message.type === 'image')).toHaveLength(2);
  });

  it('reports a failed job or a crashed worker', () => {
    client.request(photo(), settings);
    worker.reply({ type: 'error', jobId: 1, message: 'boom' });
    expect(listener.failed).toHaveBeenCalledWith('boom');
    worker.onerror?.(new Event('error'));
    expect(listener.failed).toHaveBeenCalledTimes(2);
  });

  it('stops the worker when disposed', () => {
    client.dispose();
    expect(worker.terminated).toBe(true);
    expect(worker.onmessage).toBeNull();
  });
});
