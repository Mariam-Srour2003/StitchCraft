import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SAL_MAX_PARTS } from '@hobbygrid/types';

import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { ROLES_KEY } from '../auth/roles.decorator';
import { CreateSalDto, SalProgressDto } from './dto/sal.dto';
import { StitchAlongsController } from './stitch-alongs.controller';

const guardsOf = (target: object) => Reflect.getMetadata(GUARDS_METADATA, target) ?? [];
const method = (name: string) =>
  (StitchAlongsController.prototype as unknown as Record<string, object>)[name];

describe('stitch-along routes', () => {
  it('rate limit every route per IP', () => {
    expect(guardsOf(StitchAlongsController)).toEqual([PublicLookupRateLimitGuard]);
  });

  it('let any signed-in user host, join and track progress (no role needed)', () => {
    for (const name of [
      'hostPatterns',
      'create',
      'update',
      'remove',
      'join',
      'setShowName',
      'leave',
      'progress',
      'postUpdate',
      'deleteUpdate',
    ]) {
      expect(guardsOf(method(name))).toEqual([JwtAuthGuard]);
      expect(Reflect.getMetadata(ROLES_KEY, method(name))).toBeUndefined();
    }
  });

  it('let anyone browse', () => {
    expect(guardsOf(method('list'))).toEqual([OptionalJwtAuthGuard]);
    expect(guardsOf(method('detail'))).toEqual([OptionalJwtAuthGuard]);
    expect(guardsOf(method('updates'))).toEqual([]);
  });
});

describe('CreateSalDto', () => {
  const valid = {
    patternId: '0b9f1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d',
    title: ' Winter ',
    unlockDates: ['2026-12-10T12:00:00Z'],
  };

  it('accepts one to SAL_MAX_PARTS dates', async () => {
    const dto = plainToInstance(CreateSalDto, valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.title).toBe('Winter');
  });

  it.each([
    ['no dates', { unlockDates: [] }],
    ['too many parts', { unlockDates: Array(SAL_MAX_PARTS + 1).fill('2026-12-10T12:00:00Z') }],
    ['a bad date', { unlockDates: ['soon'] }],
    ['no pattern', { patternId: undefined }],
  ])('refuses %s', async (_name, overrides) => {
    expect(
      await validate(plainToInstance(CreateSalDto, { ...valid, ...overrides })),
    ).not.toHaveLength(0);
  });

  it('progress takes a boolean', async () => {
    expect(await validate(plainToInstance(SalProgressDto, { done: 'yes' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(SalProgressDto, { done: true }))).toHaveLength(0);
  });
});
