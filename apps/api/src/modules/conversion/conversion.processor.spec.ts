import type { Job } from 'bullmq';

import type { ConversionParams } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import type { ImagingService } from '../imaging/imaging.service';
import type { StorageAdapter } from '../storage/storage-adapter';
import type { ConversionsGateway } from './conversion.gateway';
import type { ConversionJobData, ConversionJobResult } from './conversion-job-data';
import { ConversionsProcessor } from './conversion.processor';

describe('ConversionsProcessor', () => {
  const params: ConversionParams = {
    sourceImageRef: 'uploads/user-1/sprite.png',
    targetType: 'fuse_bead',
    width: 16,
    height: 16,
    colorCount: 12,
    cleanup: true,
    dither: 'light',
    beadCatalogueId: 'hama-midi',
    pixelArt: true,
  };

  function setUp(stored: ConversionParams) {
    const prisma = {
      conversionJob: { findUniqueOrThrow: jest.fn().mockResolvedValue({ params: stored }) },
      pattern: { create: jest.fn().mockResolvedValue({ id: 'pattern-1' }) },
    };
    const imaging = {
      convertImageToGrid: jest.fn().mockResolvedValue({ palette: [], grid: [] }),
    };
    const storage = { get: jest.fn().mockResolvedValue(Buffer.from('png')) };
    const processor = new ConversionsProcessor(
      prisma as unknown as PrismaService,
      imaging as unknown as ImagingService,
      storage as unknown as StorageAdapter,
      { emit: jest.fn() } as unknown as ConversionsGateway,
    );
    const job = {
      data: { conversionJobId: 'job-1', projectId: 'proj-1', patternName: 'sprite' },
      updateProgress: jest.fn(),
    } as unknown as Job<ConversionJobData, ConversionJobResult>;
    return { processor, job, imaging, prisma };
  }

  it('passes every conversion setting, pixel art included, to the imaging service', async () => {
    const { processor, job, imaging } = setUp(params);
    await expect(processor.process(job)).resolves.toEqual({ patternId: 'pattern-1' });
    expect(imaging.convertImageToGrid).toHaveBeenCalledWith(Buffer.from('png'), {
      width: 16,
      height: 16,
      colorCount: 12,
      useAiBackgroundRemoval: undefined,
      useAiUpscale: undefined,
      enhance: undefined,
      cleanup: true,
      dither: 'light',
      beadCatalogueId: 'hama-midi',
      targetType: 'fuse_bead',
      pixelArt: true,
    });
  });

  it('leaves pixel art off for jobs stored before the option existed', async () => {
    const older: ConversionParams = { ...params };
    delete older.pixelArt;
    const { processor, job, imaging } = setUp(older);
    await processor.process(job);
    expect(imaging.convertImageToGrid.mock.calls[0][1].pixelArt).toBeUndefined();
  });
});

describe('#31 subject weighting', () => {
  describe('ConversionsProcessor', () => {
    const params: ConversionParams = {
      sourceImageRef: 'uploads/user-1/cat.png',
      targetType: 'cross_stitch',
      width: 40,
      height: 30,
      colorCount: 12,
    };

    async function run(stored: ConversionParams) {
      const prisma = {
        conversionJob: { findUniqueOrThrow: jest.fn().mockResolvedValue({ params: stored }) },
        pattern: { create: jest.fn().mockResolvedValue({ id: 'pattern-1' }) },
      };
      const imaging = {
        convertImageToGrid: jest.fn().mockResolvedValue({ palette: [], grid: [] }),
      };
      const storage = { get: jest.fn().mockResolvedValue(Buffer.from('img')) };
      const processor = new ConversionsProcessor(
        prisma as unknown as PrismaService,
        imaging as unknown as ImagingService,
        storage as unknown as StorageAdapter,
        {} as ConversionsGateway,
      );
      const job = {
        data: { conversionJobId: 'job-1', projectId: 'proj-1', patternName: 'cat' },
        updateProgress: jest.fn(),
      } as unknown as Job<ConversionJobData, ConversionJobResult>;
      await expect(processor.process(job)).resolves.toEqual({ patternId: 'pattern-1' });
      return imaging.convertImageToGrid.mock.calls[0][1];
    }

    it("passes the job's subject-weighting choice to the converter", async () => {
      expect(await run({ ...params, subjectWeighting: false })).toMatchObject({
        subjectWeighting: false,
        targetType: 'cross_stitch',
      });
    });

    it('leaves it unset for jobs that never chose (the craft default applies)', async () => {
      expect((await run(params)).subjectWeighting).toBeUndefined();
    });
  });
});
