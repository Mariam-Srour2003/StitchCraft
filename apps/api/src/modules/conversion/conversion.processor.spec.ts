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
