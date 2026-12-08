import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { AnalyzeImageDto } from './analyze-image.dto';
import { CreateConversionDto } from './create-conversion.dto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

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
