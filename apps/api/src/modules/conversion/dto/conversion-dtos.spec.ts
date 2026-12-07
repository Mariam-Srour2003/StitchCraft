import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { AnalyzeImageDto } from './analyze-image.dto';
import { CreateConversionDto } from './create-conversion.dto';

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
