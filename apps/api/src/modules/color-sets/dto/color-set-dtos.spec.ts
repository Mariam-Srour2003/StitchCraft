import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { AnalyzeImageDto } from '../../conversion/dto/analyze-image.dto';
import { CreateConversionDto } from '../../conversion/dto/create-conversion.dto';
import { ColorSetFromPatternDto } from './color-set-from-pattern.dto';
import { CreateColorSetDto } from './create-color-set.dto';
import { ImportColorSetDto } from './import-color-set.dto';
import { UpdateColorSetDto } from './update-color-set.dto';

async function check<T extends object>(cls: new () => T, plain: object) {
  const dto = plainToInstance(cls, plain);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  const messages = (list: typeof errors): string[] =>
    list.flatMap((e) => [...Object.values(e.constraints ?? {}), ...messages(e.children ?? [])]);
  return { dto, errors, messages: messages(errors) };
}

const valid = {
  name: '  Shelf yarn ',
  craftHint: 'cross_stitch',
  colors: [
    { code: ' 12 ', name: ' Moss ', hex: '#4a5d23' },
    { name: 'Snow', hex: '#fff' },
    { code: '', name: 'Sky', hex: '87ceeb' },
  ],
};

describe('CreateColorSetDto', () => {
  it('accepts a valid set, trimming names and codes and normalising hex', async () => {
    const { dto, errors } = await check(CreateColorSetDto, valid);
    expect(errors).toEqual([]);
    expect(dto.name).toBe('Shelf yarn');
    expect(dto.colors[0]).toEqual({ code: '12', name: 'Moss', hex: '#4A5D23' });
    expect(dto.colors[2].code).toBeUndefined();
    expect(dto.colors[2].hex).toBe('#87CEEB');
  });

  it('accepts the short hex form only with its #', async () => {
    expect(
      (await check(CreateColorSetDto, { ...valid, colors: [{ name: 'a', hex: '#fff' }] })).errors,
    ).toEqual([]);
    expect(
      (await check(CreateColorSetDto, { ...valid, colors: [{ name: 'a', hex: 'fff' }] })).errors,
    ).not.toEqual([]);
  });

  it.each([
    ['a missing name', { ...valid, name: undefined }],
    ['a blank name', { ...valid, name: '   ' }],
    ['a name over 80 characters', { ...valid, name: 'x'.repeat(81) }],
    ['an unknown craft', { ...valid, craftHint: 'knitting' }],
    ['no colours', { ...valid, colors: [] }],
    ['colours not in a list', { ...valid, colors: 'red' }],
    [
      'more than 500 colours',
      {
        ...valid,
        colors: Array.from({ length: 501 }, (_, i) => ({ name: `c${i}`, hex: '#000000' })),
      },
    ],
    ['a bad hex', { ...valid, colors: [{ name: 'x', hex: '#12345G' }] }],
    ['a colour name', { ...valid, colors: [{ name: 'x', hex: 'red' }] }],
    ['a missing hex', { ...valid, colors: [{ name: 'x' }] }],
    ['a blank colour name', { ...valid, colors: [{ name: '  ', hex: '#000000' }] }],
    [
      'a code over 20 characters',
      { ...valid, colors: [{ code: 'c'.repeat(21), name: 'x', hex: '#000000' }] },
    ],
    ['an unknown field', { ...valid, owner: 'someone' }],
    ['an unknown colour field', { ...valid, colors: [{ name: 'x', hex: '#000000', rgb: {} }] }],
  ])('rejects %s', async (_label, plain) => {
    expect((await check(CreateColorSetDto, plain)).errors.length).toBeGreaterThan(0);
  });

  it('rejects a code used twice in the set, ignoring case', async () => {
    const { messages } = await check(CreateColorSetDto, {
      ...valid,
      colors: [
        { code: 'A1', name: 'Red', hex: '#FF0000' },
        { code: 'a1', name: 'Other red', hex: '#EE0000' },
      ],
    });
    expect(messages.join(' ')).toMatch(/only once/);
  });

  it('allows any number of colours without codes', async () => {
    const { errors } = await check(CreateColorSetDto, {
      name: 'x',
      colors: [
        { name: 'a', hex: '#000000' },
        { name: 'b', hex: '#000000' },
      ],
    });
    expect(errors).toEqual([]);
  });
});

describe('UpdateColorSetDto', () => {
  it('accepts a partial update and null to clear the craft hint', async () => {
    expect((await check(UpdateColorSetDto, { name: 'New' })).errors).toEqual([]);
    expect((await check(UpdateColorSetDto, { craftHint: null })).errors).toEqual([]);
    expect((await check(UpdateColorSetDto, {})).errors).toEqual([]);
  });

  it('validates whatever is sent', async () => {
    expect((await check(UpdateColorSetDto, { colors: [] })).errors).not.toEqual([]);
    expect((await check(UpdateColorSetDto, { name: '' })).errors).not.toEqual([]);
    expect((await check(UpdateColorSetDto, { craftHint: 'knitting' })).errors).not.toEqual([]);
  });
});

describe('ImportColorSetDto and ColorSetFromPatternDto', () => {
  it('reads multipart strings', async () => {
    const { dto, errors } = await check(ImportColorSetDto, {
      name: 'Beads',
      text: 'Red,#FF0000',
      skipInvalidLines: 'true',
    });
    expect(errors).toEqual([]);
    expect(dto.skipInvalidLines).toBe(true);
  });

  it('needs a name and a pattern id', async () => {
    expect((await check(ImportColorSetDto, { text: 'x' })).errors).not.toEqual([]);
    expect((await check(ColorSetFromPatternDto, {})).errors).not.toEqual([]);
    expect((await check(ColorSetFromPatternDto, { patternId: 'p1' })).errors).toEqual([]);
  });
});

describe('colorSetId on conversion and advisor DTOs', () => {
  const base = { targetType: 'fuse_bead', width: '40', height: '40', colorCount: '12' };
  const setId = '3f2b8c1e-2d4a-4c7e-9b1a-1c2d3e4f5a6b';

  it('is optional and must be a set id', async () => {
    for (const cls of [AnalyzeImageDto, CreateConversionDto] as const) {
      const extra = cls === CreateConversionDto ? { projectId: 'p1' } : {};
      expect((await check(cls, { ...base, ...extra })).errors).toEqual([]);
      const { dto, errors } = await check(cls, { ...base, ...extra, colorSetId: setId });
      expect(errors).toEqual([]);
      expect(dto.colorSetId).toBe(setId);
      expect((await check(cls, { ...base, ...extra, colorSetId: 'nope' })).errors).not.toEqual([]);
    }
  });
});
