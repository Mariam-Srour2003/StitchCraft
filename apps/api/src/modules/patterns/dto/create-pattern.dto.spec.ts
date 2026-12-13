import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import { CreatePatternDto } from './create-pattern.dto';

async function errorsFor(body: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(CreatePatternDto, body);
  const errors = await validate(dto);
  return errors.map((e) => e.property);
}

const base = { projectId: 'proj-1', name: 'Yoke', width: 40, height: 56 };

describe('CreatePatternDto', () => {
  it('accepts a knitting colourwork pattern with its gauge in the meta', async () => {
    expect(
      await errorsFor({
        ...base,
        type: 'knit_colorwork',
        meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28, knitMethod: 'round' },
      }),
    ).toEqual([]);
  });

  it('accepts every pattern type and rejects unknown ones', async () => {
    for (const type of PATTERN_TYPE_VALUES) expect(await errorsFor({ ...base, type })).toEqual([]);
    expect(await errorsFor({ ...base, type: 'crochet' })).toEqual(['type']);
  });
});
