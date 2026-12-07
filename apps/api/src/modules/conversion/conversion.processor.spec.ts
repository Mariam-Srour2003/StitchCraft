import { ForbiddenException } from '@nestjs/common';
import sharp from 'sharp';

import { catalogueLabel, type DmcColor, type PaletteEntry } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { ColorSetsService } from '../color-sets/color-sets.service';
import { fakeColorSetsPrisma } from '../color-sets/fake-color-sets-prisma.spec-helper';
import type { AiProvider } from '../imaging/ai-provider';
import { ImagingService } from '../imaging/imaging.service';
import type { StorageAdapter } from '../storage/storage-adapter';
import type { ConversionsGateway } from './conversion.gateway';
import { ConversionsProcessor } from './conversion.processor';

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
      pattern: { ...base.pattern, create: jest.fn(async ({ data }) => ({ id: 'pat-1', ...data })) },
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
