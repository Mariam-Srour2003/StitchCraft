import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { ROLES_KEY } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ChallengesController } from './challenges.controller';
import { CreateChallengeDto, UpdateChallengeDto } from './dto/challenge-fields.dto';
import { ChallengeEntriesQueryDto, SubmitChallengeEntryDto } from './dto/challenge-queries.dto';

const guardsOf = (target: object) => Reflect.getMetadata(GUARDS_METADATA, target) ?? [];
const rolesOf = (target: object) => Reflect.getMetadata(ROLES_KEY, target);
const method = (name: string) =>
  (ChallengesController.prototype as unknown as Record<string, object>)[name];

describe('challenge routes', () => {
  it('rate limit every route per IP', () => {
    expect(guardsOf(ChallengesController)).toEqual([PublicLookupRateLimitGuard]);
  });

  it('only moderators and admins create, edit or delete challenges', () => {
    for (const name of ['create', 'update', 'remove']) {
      expect(guardsOf(method(name))).toEqual([JwtAuthGuard, RolesGuard]);
      expect(rolesOf(method(name))).toEqual(['moderator', 'admin']);
    }
  });

  it('need a signed-in user to submit, withdraw or list eligible patterns', () => {
    for (const name of ['submit', 'withdraw', 'eligible']) {
      expect(guardsOf(method(name))).toEqual([JwtAuthGuard]);
      expect(rolesOf(method(name))).toBeUndefined();
    }
  });

  it('let anyone browse', () => {
    expect(guardsOf(method('list'))).toEqual([]);
    for (const name of ['detail', 'entries']) {
      expect(guardsOf(method(name))).toEqual([OptionalJwtAuthGuard]);
    }
  });
});

describe('challenge DTOs', () => {
  const valid = {
    title: '  Winter  ',
    theme: 'Snow',
    description: 'Make something wintry',
    startsAt: '2026-12-01T00:00:00Z',
    endsAt: '2026-12-31T00:00:00+01:00',
  };

  it('accept a challenge and trim its text', async () => {
    const dto = plainToInstance(CreateChallengeDto, valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.title).toBe('Winter');
  });

  it.each([
    ['an unknown craft', { allowedCrafts: ['knitting'] }],
    ['a repeated craft', { allowedCrafts: ['diamond', 'diamond'] }],
    ['zero entries', { maxEntriesPerUser: 0 }],
    ['too many entries', { maxEntriesPerUser: 11 }],
    ['a date that is not ISO 8601', { startsAt: 'next tuesday' }],
    ['an empty title', { title: '   ' }],
  ])('refuse %s', async (_name, overrides) => {
    expect(
      await validate(plainToInstance(CreateChallengeDto, { ...valid, ...overrides })),
    ).not.toHaveLength(0);
  });

  it('allow partial updates', async () => {
    expect(await validate(plainToInstance(UpdateChallengeDto, { theme: 'Ice' }))).toHaveLength(0);
  });

  it('take a pattern id and known sorts only', async () => {
    expect(
      await validate(plainToInstance(SubmitChallengeEntryDto, { patternId: 'x' })),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(ChallengeEntriesQueryDto, { sort: 'most_liked' })),
    ).toHaveLength(0);
    expect(
      await validate(plainToInstance(ChallengeEntriesQueryDto, { sort: 'random' })),
    ).not.toHaveLength(0);
  });
});
