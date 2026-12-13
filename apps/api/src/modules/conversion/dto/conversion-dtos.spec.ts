import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { AnalyzeImageDto } from './analyze-image.dto';
import { CreateConversionDto } from './create-conversion.dto';
import { plainToInstance } from 'class-transformer';
import { validateSync, validate } from 'class-validator';
import { gaugeMeta } from '../conversion.processor';

/** The app's global pipe (main.ts): unknown fields are rejected, strings coerced. */
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Multipart form fields arrive as strings. */
const fields = (extra: Record<string, string> = {}) => ({
  targetType: 'fuse_bead',
  width: '16',
  height: '16',
  colorCount: '12',
  ...extra,
});

describe.each([
  ['CreateConversionDto', CreateConversionDto, { projectId: 'proj-1' }],
  ['AnalyzeImageDto', AnalyzeImageDto, {}],
] as const)('%s', (_name, metatype, base) => {
  const validate = (extra: Record<string, string>) =>
    pipe.transform({ ...base, ...fields(extra) }, { type: 'body', metatype });

  it('accepts pixelArt from a form field and turns it into a boolean', async () => {
    await expect(validate({ pixelArt: 'true' })).resolves.toMatchObject({ pixelArt: true });
    await expect(validate({ pixelArt: 'false' })).resolves.toMatchObject({ pixelArt: false });
  });

  it('leaves pixelArt out when it is not sent', async () => {
    const dto = await validate({});
    expect(dto.pixelArt).toBeUndefined();
    expect(dto.width).toBe(16);
  });

  it('still rejects fields it does not know', async () => {
    await expect(validate({ pixelArtt: 'true' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('#31 subject weighting', () => {
  /** Multipart fields arrive as strings. */
  const fields = { targetType: 'cross_stitch', width: '60', height: '40', colorCount: '24' };

  describe.each([
    ['CreateConversionDto', CreateConversionDto, { ...fields, projectId: 'proj-1' }],
    ['AnalyzeImageDto', AnalyzeImageDto, fields],
  ] as const)('%s subjectWeighting', (_name, Dto, base) => {
    const parse = (extra: Record<string, unknown>) => {
      const dto = plainToInstance(Dto as new () => object, { ...base, ...extra }) as {
        subjectWeighting?: boolean;
      };
      return { dto, errors: validateSync(dto) };
    };

    it('reads "true" and "false" form fields as booleans', () => {
      expect(parse({ subjectWeighting: 'true' })).toMatchObject({
        dto: { subjectWeighting: true },
        errors: [],
      });
      expect(parse({ subjectWeighting: 'false' })).toMatchObject({
        dto: { subjectWeighting: false },
        errors: [],
      });
    });

    it('is optional', () => {
      const { dto, errors } = parse({});
      expect(errors).toEqual([]);
      expect(dto.subjectWeighting).toBeUndefined();
    });
  });
});

describe('#33 knitting gauge', () => {
  // Multipart form fields arrive as strings.
  const fields = { targetType: 'knit_colorwork', width: '60', height: '56', colorCount: '8' };

  describe('conversion DTOs', () => {
    it('accept knitting with a gauge from form fields', async () => {
      for (const [Dto, extra] of [
        [CreateConversionDto, { projectId: 'proj-1' }],
        [AnalyzeImageDto, {}],
      ] as const) {
        const dto = plainToInstance(Dto, {
          ...fields,
          ...extra,
          stitchGauge: '22.5',
          rowGauge: '30',
        });
        expect(await validate(dto)).toEqual([]);
        expect(dto).toMatchObject({
          targetType: 'knit_colorwork',
          stitchGauge: 22.5,
          rowGauge: 30,
        });
      }
    });

    it('accept a filet cut-off of 0-255 and reject others', async () => {
      const ok = plainToInstance(AnalyzeImageDto, {
        ...fields,
        targetType: 'crochet_filet',
        filetThreshold: '140',
      });
      expect(await validate(ok)).toEqual([]);
      expect(ok.filetThreshold).toBe(140);
      for (const bad of ['-1', '256', '12.5']) {
        const dto = plainToInstance(CreateConversionDto, {
          ...fields,
          projectId: 'p',
          targetType: 'crochet_filet',
          filetThreshold: bad,
        });
        expect((await validate(dto)).map((e) => e.property)).toEqual(['filetThreshold']);
      }
    });

    it('reject a nonsense gauge', async () => {
      const dto = plainToInstance(AnalyzeImageDto, { ...fields, stitchGauge: '0', rowGauge: 'x' });
      const props = (await validate(dto)).map((e) => e.property).sort();
      expect(props).toEqual(['rowGauge', 'stitchGauge']);
    });
  });

  describe('gaugeMeta', () => {
    it('stores the gauge on converted knitting patterns, defaulting to 20 x 28, flat', () => {
      expect(gaugeMeta({ targetType: 'knit_colorwork' })).toEqual({
        stitchGauge: 20,
        rowGauge: 28,
        knitMethod: 'flat',
      });
      expect(gaugeMeta({ targetType: 'knit_colorwork', stitchGauge: 24, rowGauge: 32 })).toEqual({
        stitchGauge: 24,
        rowGauge: 32,
        knitMethod: 'flat',
      });
    });

    it('stores the crochet gauge defaults: C2C tiles, single crochet, filet blocks', () => {
      expect(gaugeMeta({ targetType: 'crochet_c2c' })).toMatchObject({
        stitchGauge: 5.5,
        rowGauge: 5.5,
      });
      expect(gaugeMeta({ targetType: 'crochet_tapestry' })).toMatchObject({
        stitchGauge: 12,
        rowGauge: 14,
        knitMethod: 'flat',
      });
      expect(gaugeMeta({ targetType: 'crochet_filet' })).toMatchObject({
        stitchGauge: 10,
        rowGauge: 10,
      });
    });

    it('adds nothing for crafts not sized by gauge', () => {
      expect(gaugeMeta({ targetType: 'cross_stitch', stitchGauge: 20 })).toEqual({});
    });
  });
});

describe('CreateConversionDto mosaic piece sizes', () => {
  const validate = (extra: Record<string, string>) =>
    pipe.transform(
      { projectId: 'proj-1', ...fields({ targetType: 'mosaic', ...extra }) },
      { type: 'body', metatype: CreateConversionDto },
    );

  it.each([
    ['tile', '20'],
    ['brick', '8'],
    ['cube', '19'],
    ['sticky-note', '76'],
    ['rhinestone', '3.9'],
  ])('accepts the piece size the converter sends for %s', async (mosaicMaterial, tileSizeMm) => {
    await expect(validate({ mosaicMaterial, tileSizeMm })).resolves.toMatchObject({
      tileSizeMm: Number(tileSizeMm),
    });
  });

  it('rejects a size no material has', async () => {
    await expect(validate({ tileSizeMm: '13' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
