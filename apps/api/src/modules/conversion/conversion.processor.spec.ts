import type { Job } from 'bullmq';

import type { ConversionParams } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import type { ImagingService } from '../imaging/imaging.service';
import type { StorageAdapter } from '../storage/storage-adapter';
import type { ConversionsGateway } from './conversion.gateway';
import type { ConversionJobData, ConversionJobResult } from './conversion-job-data';
import { ConversionsProcessor } from './conversion.processor';
import { ForbiddenException } from '@nestjs/common';
import sharp from 'sharp';
import { catalogueLabel, type DmcColor, type PaletteEntry } from '@hobbygrid/types';
import { ColorSetsService } from '../color-sets/color-sets.service';
import { fakeColorSetsPrisma } from '../color-sets/fake-color-sets-prisma.spec-helper';
import type { AiProvider } from '../imaging/ai-provider';
import { ImagingService } from '../imaging/imaging.service';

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

describe('#34 colour sets', () => {
  const SET_COLORS = [
    { code: 'Y1', name: 'Poppy', hex: '#D02020' },
    { code: 'Y2', name: 'Lagoon', hex: '#2040C0' },
    { name: 'Cream', hex: '#F4EEDC' },
  ];

  /** A 40x40 photo-ish gradient with many more shades than the set has. */
  async function gradientPng(): Promise<Buffer> {
    const size = 40;
    const data = Buffer.alloc(size * size * 3);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        data.set([x * 6, y * 6, (x + y) * 3], (y * size + x) * 3);
      }
    }
    return sharp(data, { raw: { width: size, height: size, channels: 3 } })
      .png()
      .toBuffer();
  }

  describe('ConversionsProcessor with a colour set', () => {
    let prisma: ReturnType<typeof fakeColorSetsPrisma> & {
      conversionJob: { findUniqueOrThrow: jest.Mock };
      pattern: { findUnique: jest.Mock; create: jest.Mock };
    };
    let processor: ConversionsProcessor;
    let setId: string;

    const job = (params: object, userId = 'alice') => {
      prisma.conversionJob.findUniqueOrThrow.mockResolvedValue({ id: 'job-1', userId, params });
      return {
        data: { conversionJobId: 'job-1', projectId: 'proj-1', patternName: 'Gradient' },
        updateProgress: jest.fn(),
      } as never;
    };

    beforeEach(async () => {
      const base = fakeColorSetsPrisma();
      prisma = Object.assign(base, {
        conversionJob: { findUniqueOrThrow: jest.fn() },
        pattern: {
          ...base.pattern,
          create: jest.fn(async ({ data }) => ({ id: 'pat-1', ...data })),
        },
      });
      const colorSets = new ColorSetsService(prisma as unknown as PrismaService);
      setId = (await colorSets.create('alice', { name: 'Shelf yarn', colors: SET_COLORS })).id;
      const png = await gradientPng();
      const ai = { isConfigured: () => false } as unknown as AiProvider;
      processor = new ConversionsProcessor(
        prisma as unknown as PrismaService,
        new ImagingService(ai),
        { get: jest.fn().mockResolvedValue(png) } as unknown as StorageAdapter,
        {} as ConversionsGateway,
        colorSets,
      );
    });

    const params = {
      sourceImageRef: 'uploads/alice/x.png',
      targetType: 'cross_stitch',
      width: 30,
      height: 30,
      colorCount: 12,
    };

    it('builds the palette from the set’s colours only, capped at what the set has', async () => {
      await processor.process(job({ ...params, colorSetId: setId }));
      const palette = prisma.pattern.create.mock.calls[0][0].data.palette as PaletteEntry[];
      expect(palette.length).toBeGreaterThan(0);
      expect(palette.length).toBeLessThanOrEqual(SET_COLORS.length);
      for (const { color } of palette) {
        const c = color as DmcColor;
        expect(SET_COLORS.map((s) => s.hex)).toContain(c.hex);
        expect(c.colorSet).toEqual({ id: setId, name: 'Shelf yarn' });
        expect(catalogueLabel(c)).toMatch(/^Shelf yarn /);
      }
    });

    it('uses DMC thread when no set is chosen', async () => {
      await processor.process(job(params));
      const palette = prisma.pattern.create.mock.calls[0][0].data.palette as PaletteEntry[];
      expect(palette.length).toBeGreaterThan(SET_COLORS.length);
      for (const { color } of palette) expect((color as DmcColor).colorSet).toBeUndefined();
    });

    it('fails the job if the set is not the job owner’s', async () => {
      await expect(
        processor.process(job({ ...params, colorSetId: setId }, 'bob')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.pattern.create).not.toHaveBeenCalled();
    });
  });
});
