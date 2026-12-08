import { ForbiddenException, NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service';
import type { ColorSetsService } from '../color-sets/color-sets.service';
import type { StorageAdapter } from '../storage/storage-adapter';
import { ConversionsService, storageSafeFileName } from './conversion.service';

describe('ConversionsService', () => {
  let service: ConversionsService;
  let prisma: {
    project: { findUnique: jest.Mock };
    conversionJob: { create: jest.Mock; findUnique: jest.Mock };
  };
  let storage: { put: jest.Mock };
  let queue: { add: jest.Mock };
  let colorSets: { resolveForConversion: jest.Mock };

  const file = {
    buffer: Buffer.from('fake-image-bytes'),
    originalname: 'cat.png',
    mimetype: 'image/png',
  };

  beforeEach(() => {
    prisma = {
      project: { findUnique: jest.fn() },
      conversionJob: { create: jest.fn(), findUnique: jest.fn() },
    };
    storage = { put: jest.fn() };
    queue = { add: jest.fn() };
    colorSets = { resolveForConversion: jest.fn().mockResolvedValue([]) };
    service = new ConversionsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageAdapter,
      queue as never,
      colorSets as unknown as ColorSetsService,
    );
  });

  describe('create', () => {
    const dto = {
      projectId: 'proj-1',
      targetType: 'cross_stitch' as const,
      width: 40,
      height: 40,
      colorCount: 12,
    };

    it('rejects converting into a project owned by another user', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'someone-else' });
      await expect(service.create('user-1', dto, file)).rejects.toBeInstanceOf(ForbiddenException);
      expect(storage.put).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('rejects converting into a nonexistent project', async () => {
      prisma.project.findUnique.mockResolvedValueOnce(null);
      await expect(service.create('user-1', dto, file)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('stores the upload, creates a queued job row, and enqueues work with matching ids', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValueOnce({ id: 'job-1' });

      const result = await service.create('user-1', dto, file);

      expect(result).toEqual({ jobId: 'job-1' });
      expect(storage.put).toHaveBeenCalledWith(
        expect.stringContaining('uploads/user-1/'),
        file.buffer,
        'image/png',
      );

      const [createArgs] = prisma.conversionJob.create.mock.calls[0];
      expect(createArgs.data.status).toBe('queued');
      expect(createArgs.data.progress).toBe(0);
      expect(createArgs.data.params.sourceImageRef).toEqual(
        expect.stringContaining('uploads/user-1/'),
      );

      const [, jobPayload, jobOptions] = queue.add.mock.calls[0];
      expect(jobPayload.conversionJobId).toBe('job-1');
      expect(jobPayload.projectId).toBe('proj-1');
      expect(jobOptions.jobId).toBe('job-1'); // DB row id and BullMQ job id are kept in sync
    });

    it('stores the pixel-art setting with the job params', async () => {
      prisma.project.findUnique.mockResolvedValue({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValue({ id: 'job-1' });

      await service.create('user-1', { ...dto, pixelArt: true }, file);
      expect(prisma.conversionJob.create.mock.calls[0][0].data.params.pixelArt).toBe(true);

      await service.create('user-1', dto, file);
      expect(prisma.conversionJob.create.mock.calls[1][0].data.params.pixelArt).toBeUndefined();
    });

    it('keeps the subject-weighting choice with the job, and leaves it unset by default', async () => {
      prisma.project.findUnique.mockResolvedValue({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValue({ id: 'job-1' });

      await service.create('user-1', { ...dto, subjectWeighting: false }, file);
      await service.create('user-1', dto, file);

      expect(prisma.conversionJob.create.mock.calls[0][0].data.params.subjectWeighting).toBe(false);
      expect(
        prisma.conversionJob.create.mock.calls[1][0].data.params.subjectWeighting,
      ).toBeUndefined();
    });

    it('checks the colour set is the user’s and stores its id with the job', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValueOnce({ id: 'job-1' });

      await service.create('user-1', { ...dto, colorSetId: 'set-1' }, file);

      expect(colorSets.resolveForConversion).toHaveBeenCalledWith(
        'user-1',
        'set-1',
        'cross_stitch',
      );
      const [createArgs] = prisma.conversionJob.create.mock.calls[0];
      expect(createArgs.data.params.colorSetId).toBe('set-1');
    });

    it('refuses another user’s colour set before storing or queueing anything', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
      colorSets.resolveForConversion.mockRejectedValueOnce(new ForbiddenException());

      await expect(
        service.create('user-1', { ...dto, colorSetId: 'set-of-someone-else' }, file),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(storage.put).not.toHaveBeenCalled();
      expect(prisma.conversionJob.create).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('leaves colorSetId out (and skips the check) when no set is chosen', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValueOnce({ id: 'job-1' });

      await service.create('user-1', dto, file);

      expect(colorSets.resolveForConversion).not.toHaveBeenCalled();
      expect(prisma.conversionJob.create.mock.calls[0][0].data.params).not.toHaveProperty(
        'colorSetId',
      );
    });

    it('derives the pattern name from the uploaded filename', async () => {
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValueOnce({ id: 'job-1' });

      await service.create('user-1', dto, file);

      const [, jobPayload] = queue.add.mock.calls[0];
      expect(jobPayload.patternName).toBe('cat');
    });

    it('keeps the filet cut-off only for filet crochet', async () => {
      prisma.project.findUnique.mockResolvedValue({ id: 'proj-1', userId: 'user-1' });
      prisma.conversionJob.create.mockResolvedValue({ id: 'job-1' });

      await service.create(
        'user-1',
        { ...dto, targetType: 'crochet_filet', filetThreshold: 90 },
        file,
      );
      await service.create('user-1', { ...dto, filetThreshold: 90 }, file);

      const [filet, cross] = prisma.conversionJob.create.mock.calls.map(
        ([args]) => args.data.params,
      );
      expect(filet).toMatchObject({
        targetType: 'crochet_filet',
        filetThreshold: 90,
        stitchGauge: undefined,
      });
      expect(cross).not.toHaveProperty('filetThreshold');
    });

    it('keeps tile and quilt sizes only for the craft they belong to', async () => {
      const sizes = { tileSizeMm: 10, groutMm: 1, quiltSquareIn: 2.5 };
      const paramsFor = async (targetType: 'mosaic' | 'pixel_quilt' | 'cross_stitch') => {
        prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj-1', userId: 'user-1' });
        prisma.conversionJob.create.mockResolvedValueOnce({ id: 'job-1' });
        await service.create('user-1', { ...dto, ...sizes, targetType }, file);
        return prisma.conversionJob.create.mock.calls.at(-1)[0].data.params;
      };
      const mosaic = await paramsFor('mosaic');
      expect(mosaic).toMatchObject({ tileSizeMm: 10, groutMm: 1 });
      expect(mosaic.quiltSquareIn).toBeUndefined();
      const quilt = await paramsFor('pixel_quilt');
      expect(quilt.quiltSquareIn).toBe(2.5);
      expect(quilt.tileSizeMm).toBeUndefined();
      const stitch = await paramsFor('cross_stitch');
      expect(stitch.tileSizeMm).toBeUndefined();
      expect(stitch.quiltSquareIn).toBeUndefined();
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException for a missing job', async () => {
      prisma.conversionJob.findUnique.mockResolvedValueOnce(null);
      await expect(service.findOne('user-1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ForbiddenException for a job owned by another user', async () => {
      prisma.conversionJob.findUnique.mockResolvedValueOnce({
        id: 'job-1',
        userId: 'someone-else',
      });
      await expect(service.findOne('user-1', 'job-1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns the job for its owner', async () => {
      prisma.conversionJob.findUnique.mockResolvedValueOnce({
        id: 'job-1',
        userId: 'user-1',
        status: 'processing',
        progress: 42,
        params: {
          sourceImageRef: 'x',
          targetType: 'cross_stitch',
          width: 40,
          height: 40,
          colorCount: 12,
        },
        resultPatternId: null,
        error: null,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      });

      const job = await service.findOne('user-1', 'job-1');
      expect(job.progress).toBe(42);
      expect(job.resultPatternId).toBeUndefined();
    });
  });

  describe('storageSafeFileName', () => {
    it('keeps ordinary names', () => {
      expect(storageSafeFileName('cat.png')).toBe('cat.png');
    });

    it('cannot steer the storage key elsewhere', () => {
      expect(storageSafeFileName('../../etc/passwd')).toBe('passwd');
      expect(storageSafeFileName('..\\..\\boot.ini')).toBe('boot.ini');
      expect(storageSafeFileName('..')).toBe('upload');
      expect(storageSafeFileName('my photo\u0000.png')).toBe('my_photo_.png');
      expect(storageSafeFileName('')).toBe('upload');
    });
  });
});
