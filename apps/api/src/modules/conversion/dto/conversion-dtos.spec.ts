import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { gaugeMeta } from '../conversion.processor';
import { AnalyzeImageDto } from './analyze-image.dto';
import { CreateConversionDto } from './create-conversion.dto';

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
      expect(dto).toMatchObject({ targetType: 'knit_colorwork', stitchGauge: 22.5, rowGauge: 30 });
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

  it('adds nothing for crafts not sized by gauge', () => {
    expect(gaugeMeta({ targetType: 'cross_stitch', stitchGauge: 20 })).toEqual({});
  });
});
