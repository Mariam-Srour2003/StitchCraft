import { HttpException } from '@nestjs/common';

import { encodeGrid } from '@hobbygrid/types';

import { FixedClock } from '../../common/clock/clock';
import type { PrismaService } from '../../prisma/prisma.service';
import { ENTRY_SELECT, VISIBLE_ENTRY_WHERE } from './challenge.mapper';
import { CHALLENGE_ENTRY_RATE_LIMIT, ChallengeRateLimits } from './challenge-rate-limits';
import { ChallengesService } from './challenges.service';

const START = new Date('2026-12-01T00:00:00.000Z');
const END = new Date('2026-12-31T00:00:00.000Z');
const DURING = Date.parse('2026-12-10T12:00:00.000Z');
const PATTERN_ID = '7d0c3f0e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

function challengeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ch-1',
    title: 'Winter motifs',
    theme: 'Snow',
    description: 'Anything wintry',
    allowedCrafts: [] as string[],
    maxEntriesPerUser: 1,
    startsAt: START,
    endsAt: END,
    _count: { entries: 2 },
    ...overrides,
  };
}

function ownedPattern(overrides: Record<string, unknown> = {}) {
  return {
    id: PATTERN_ID,
    shareToken: 'T'.repeat(32),
    galleryRemovedAt: null as Date | null,
    project: { userId: 'alice' },
    galleryListing: { title: 'Snowflake', craftType: 'cross_stitch', hiddenAt: null } as {
      title: string;
      craftType: string;
      hiddenAt: Date | null;
    } | null,
    ...overrides,
  };
}

function entryRow(id: string, likeCount: number, submittedAt: string, userId = 'bob') {
  return {
    id,
    userId,
    submittedAt: new Date(submittedAt),
    pattern: {
      width: 2,
      height: 1,
      palette: [{ index: 0, symbol: 'A', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 } } }],
      grid: encodeGrid([[0, null]]),
      shareToken: `${id}`.padEnd(32, 'x'),
      likeCount,
      galleryListing: { title: `Entry ${id}`, craftType: 'cross_stitch', creditName: 'Rosa' },
    },
  };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  return (error as HttpException).getStatus();
}

describe('ChallengesService', () => {
  let clock: FixedClock;
  let service: ChallengesService;
  let prisma: {
    challenge: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    challengeEntry: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
    };
    pattern: { findUnique: jest.Mock; findMany: jest.Mock };
    user: { findUnique: jest.Mock };
  };
  const roles: Record<string, string> = { mod: 'moderator', admin: 'admin' };

  beforeEach(() => {
    clock = new FixedClock(DURING);
    prisma = {
      challenge: {
        findUnique: jest.fn().mockResolvedValue(challengeRow()),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'ch-new' }),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      },
      challengeEntry: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(({ data }) =>
          Promise.resolve(entryRow('new', 0, (data.submittedAt as Date).toISOString(), 'alice')),
        ),
        delete: jest.fn().mockResolvedValue({}),
      },
      pattern: {
        findUnique: jest.fn().mockResolvedValue(ownedPattern()),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findUnique: jest.fn(({ where }) =>
          Promise.resolve({ role: roles[where.id as string] ?? 'user' }),
        ),
      },
    };
    service = new ChallengesService(
      prisma as unknown as PrismaService,
      clock,
      new ChallengeRateLimits(clock),
    );
  });

  describe('status from the server clock', () => {
    it.each([
      ['2026-11-30T23:59:59.999Z', 'upcoming'],
      ['2026-12-01T00:00:00.000Z', 'open'],
      ['2026-12-30T23:59:59.999Z', 'open'],
      ['2026-12-31T00:00:00.000Z', 'ended'],
    ])('at %s the challenge is %s', async (at, status) => {
      clock.set(at);
      expect((await service.detail(null, 'ch-1')).status).toBe(status);
    });

    it('reports its own clock so countdowns can correct for skew', async () => {
      expect((await service.detail(null, 'ch-1')).serverTime).toBe(new Date(DURING).toISOString());
    });

    it('lists open, then upcoming, then ended, with the status computed for each', async () => {
      prisma.challenge.findMany
        .mockResolvedValueOnce([challengeRow({ id: 'open' })])
        .mockResolvedValueOnce([
          challengeRow({
            id: 'soon',
            startsAt: new Date('2027-01-01'),
            endsAt: new Date('2027-02-01'),
          }),
        ])
        .mockResolvedValueOnce([
          challengeRow({
            id: 'past',
            startsAt: new Date('2026-10-01'),
            endsAt: new Date('2026-11-01'),
          }),
        ]);
      const list = await service.list();
      expect(list.map((c) => [c.id, c.status])).toEqual([
        ['open', 'open'],
        ['soon', 'upcoming'],
        ['past', 'ended'],
      ]);
      const now = new Date(DURING);
      expect(prisma.challenge.findMany.mock.calls[0][0].where).toEqual({
        startsAt: { lte: now },
        endsAt: { gt: now },
      });
    });

    it('counts only visible entries', async () => {
      await service.detail(null, 'ch-1');
      expect(prisma.challenge.findUnique.mock.calls[0][0].select._count).toEqual({
        select: { entries: { where: VISIBLE_ENTRY_WHERE } },
      });
    });
  });

  describe('public DTOs', () => {
    it('a challenge carries no creator', async () => {
      const detail = await service.detail('bob', 'ch-1');
      expect(Object.keys(detail).sort()).toEqual(
        [
          'allowedCrafts',
          'canEdit',
          'canSubmit',
          'description',
          'endsAt',
          'entryCount',
          'favourites',
          'id',
          'maxEntriesPerUser',
          'myEntryCount',
          'serverTime',
          'startsAt',
          'status',
          'theme',
          'title',
        ].sort(),
      );
      expect(JSON.stringify(detail)).not.toContain('createdBy');
    });

    it('an entry card has no user or pattern ids, only the share token', async () => {
      prisma.challengeEntry.findMany.mockResolvedValueOnce([
        entryRow('e1', 3, '2026-12-02T00:00:00Z'),
      ]);
      const page = await service.entries('alice', 'ch-1', {});
      const card = page.items[0];
      expect(Object.keys(card).sort()).toEqual(
        [
          'creditName',
          'height',
          'id',
          'likeCount',
          'mine',
          'preview',
          'submittedAt',
          'title',
          'token',
          'type',
          'width',
        ].sort(),
      );
      expect(JSON.stringify(card)).not.toContain('bob');
      expect(card.mine).toBe(false);
      expect(ENTRY_SELECT.pattern.select).not.toHaveProperty('meta');
    });

    it('marks the viewer’s own entries', async () => {
      prisma.challengeEntry.findMany.mockResolvedValueOnce([
        entryRow('e1', 3, '2026-12-02T00:00:00Z'),
      ]);
      expect((await service.entries('bob', 'ch-1', {})).items[0].mine).toBe(true);
    });
  });

  describe('entries grid', () => {
    it('shows only entries still visible in the gallery (moderated ones disappear)', async () => {
      await service.entries(null, 'ch-1', {});
      expect(prisma.challengeEntry.findMany.mock.calls[0][0].where).toEqual({
        challengeId: 'ch-1',
        pattern: {
          shareToken: { not: null },
          galleryRemovedAt: null,
          galleryListing: { is: { hiddenAt: null } },
        },
      });
    });

    it('sorts newest first or by likes (ties to the earlier entry)', async () => {
      await service.entries(null, 'ch-1', { sort: 'newest' });
      await service.entries(null, 'ch-1', { sort: 'most_liked' });
      expect(prisma.challengeEntry.findMany.mock.calls[0][0].orderBy).toEqual([
        { submittedAt: 'desc' },
        { id: 'desc' },
      ]);
      expect(prisma.challengeEntry.findMany.mock.calls[1][0].orderBy).toEqual([
        { pattern: { likeCount: 'desc' } },
        { submittedAt: 'asc' },
        { id: 'asc' },
      ]);
    });

    it('pages with an offset cursor', async () => {
      prisma.challengeEntry.findMany.mockResolvedValueOnce([
        entryRow('e1', 1, '2026-12-02T00:00:00Z'),
        entryRow('e2', 1, '2026-12-02T00:00:00Z'),
      ]);
      const first = await service.entries(null, 'ch-1', { limit: 1 });
      expect(first.items).toHaveLength(1);
      expect(first.nextCursor).not.toBeNull();
      await service.entries(null, 'ch-1', { limit: 1, cursor: first.nextCursor! });
      expect(prisma.challengeEntry.findMany.mock.calls[1][0]).toMatchObject({ skip: 1, take: 2 });
    });

    it('says the entries are locked once the challenge has ended', async () => {
      expect((await service.entries(null, 'ch-1', {})).locked).toBe(false);
      clock.set(END.getTime());
      expect((await service.entries(null, 'ch-1', {})).locked).toBe(true);
    });
  });

  describe('submitting', () => {
    it('enters an own published pattern while open, stamped with the server time', async () => {
      const card = await service.submit('alice', 'ch-1', PATTERN_ID);
      expect(prisma.challengeEntry.create).toHaveBeenCalledWith({
        data: {
          challengeId: 'ch-1',
          patternId: PATTERN_ID,
          userId: 'alice',
          submittedAt: new Date(DURING),
        },
        select: ENTRY_SELECT,
      });
      expect(card.mine).toBe(true);
    });

    it('refuses before the start and after the end', async () => {
      clock.set(START.getTime() - 1);
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(403);
      clock.set(END.getTime());
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(403);
      expect(prisma.challengeEntry.create).not.toHaveBeenCalled();
    });

    it('refuses someone else’s pattern', async () => {
      expect(await statusOf(service.submit('bob', 'ch-1', PATTERN_ID))).toBe(403);
    });

    it('refuses a missing pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(null);
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(404);
    });

    it.each([
      ['not in the gallery', { galleryListing: null }],
      ['link revoked', { shareToken: null }],
      ['removed by a moderator', { galleryRemovedAt: new Date() }],
      [
        'hidden pending review',
        { galleryListing: { title: 'x', craftType: 'cross_stitch', hiddenAt: new Date() } },
      ],
    ])('refuses a pattern that is %s', async (_name, overrides) => {
      prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern(overrides));
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(400);
    });

    it('refuses a craft the challenge does not take, by the listing’s craft', async () => {
      prisma.challenge.findUnique.mockResolvedValue(challengeRow({ allowedCrafts: ['fuse_bead'] }));
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(400);
      prisma.challenge.findUnique.mockResolvedValue(
        challengeRow({ allowedCrafts: ['fuse_bead', 'cross_stitch'] }),
      );
      await expect(service.submit('alice', 'ch-1', PATTERN_ID)).resolves.toBeDefined();
    });

    it('enforces the per-user limit (default 1)', async () => {
      prisma.challengeEntry.count.mockResolvedValueOnce(1);
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(409);
    });

    it('allows up to maxEntriesPerUser', async () => {
      prisma.challenge.findUnique.mockResolvedValue(challengeRow({ maxEntriesPerUser: 3 }));
      prisma.challengeEntry.count.mockResolvedValueOnce(2).mockResolvedValueOnce(3);
      await expect(service.submit('alice', 'ch-1', PATTERN_ID)).resolves.toBeDefined();
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(409);
    });

    it('maps a duplicate pattern and the database limit trigger to 409', async () => {
      prisma.challengeEntry.create.mockRejectedValueOnce({ code: 'P2002' });
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(409);
      prisma.challengeEntry.create.mockRejectedValueOnce(
        new Error('ERROR: challenge entry limit reached (1 per user)'),
      );
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(409);
    });

    it('rate limits entry changes per user', async () => {
      prisma.challenge.findUnique.mockResolvedValue(challengeRow({ maxEntriesPerUser: 10 }));
      for (let i = 0; i < CHALLENGE_ENTRY_RATE_LIMIT; i++) {
        await service.submit('alice', 'ch-1', PATTERN_ID);
      }
      expect(await statusOf(service.submit('alice', 'ch-1', PATTERN_ID))).toBe(429);
      clock.advance(60_000);
      await expect(service.submit('alice', 'ch-1', PATTERN_ID)).resolves.toBeDefined();
    });

    it('offers own gallery patterns with a reason when one cannot enter', async () => {
      prisma.challenge.findUnique.mockResolvedValue(
        challengeRow({ allowedCrafts: ['cross_stitch'] }),
      );
      prisma.pattern.findMany.mockResolvedValueOnce([
        { id: 'p1', galleryListing: { title: 'One', craftType: 'cross_stitch' } },
        { id: 'p2', galleryListing: { title: 'Two', craftType: 'diamond' } },
        { id: 'p3', galleryListing: { title: 'Three', craftType: 'cross_stitch' } },
      ]);
      prisma.challengeEntry.findMany.mockResolvedValueOnce([{ patternId: 'p3' }]);
      const list = await service.eligiblePatterns('alice', 'ch-1');
      expect(list.map((p) => [p.patternId, p.reason])).toEqual([
        ['p1', null],
        ['p2', 'This craft is not part of the challenge'],
        ['p3', 'Already entered'],
      ]);
      expect(prisma.pattern.findMany.mock.calls[0][0].where).toMatchObject({
        project: { userId: 'alice' },
        galleryRemovedAt: null,
      });
    });
  });

  describe('withdrawing and locking', () => {
    beforeEach(() => {
      prisma.challengeEntry.findUnique.mockResolvedValue({ challengeId: 'ch-1', userId: 'alice' });
    });

    it('withdraws one’s own entry while open', async () => {
      await service.withdraw('alice', 'ch-1', 'e1');
      expect(prisma.challengeEntry.delete).toHaveBeenCalledWith({ where: { id: 'e1' } });
    });

    it('refuses someone else’s entry, or one from another challenge', async () => {
      expect(await statusOf(service.withdraw('bob', 'ch-1', 'e1'))).toBe(403);
      prisma.challengeEntry.findUnique.mockResolvedValueOnce({
        challengeId: 'ch-2',
        userId: 'alice',
      });
      expect(await statusOf(service.withdraw('alice', 'ch-1', 'e1'))).toBe(404);
    });

    it('locks entries once the challenge has ended', async () => {
      clock.set(END.getTime() + 1);
      expect(await statusOf(service.withdraw('alice', 'ch-1', 'e1'))).toBe(403);
      expect(prisma.challengeEntry.delete).not.toHaveBeenCalled();
    });

    it('lets nobody submit after the end, and says so in the detail', async () => {
      clock.set(END.getTime());
      const detail = await service.detail('alice', 'ch-1');
      expect(detail.canSubmit).toBe(false);
      expect(detail.status).toBe('ended');
    });
  });

  describe('community favourites', () => {
    it('are null while the challenge is open', async () => {
      expect((await service.detail(null, 'ch-1')).favourites).toBeNull();
      expect(prisma.challengeEntry.findMany).not.toHaveBeenCalled();
    });

    it('rank the top 3 visible entries by likes, ties to the earliest submission', async () => {
      clock.set(END.getTime());
      prisma.challengeEntry.findMany.mockResolvedValueOnce([
        entryRow('late-tie', 7, '2026-12-20T00:00:00Z'),
        entryRow('top', 9, '2026-12-25T00:00:00Z'),
        entryRow('early-tie', 7, '2026-12-05T00:00:00Z'),
      ]);
      const detail = await service.detail(null, 'ch-1');
      expect(detail.favourites!.map((f) => f.id)).toEqual(['top', 'early-tie', 'late-tie']);
      expect(prisma.challengeEntry.findMany).toHaveBeenCalledWith({
        where: { challengeId: 'ch-1', ...VISIBLE_ENTRY_WHERE },
        orderBy: [{ pattern: { likeCount: 'desc' } }, { submittedAt: 'asc' }, { id: 'asc' }],
        take: 3,
        select: ENTRY_SELECT,
      });
    });

    it('are empty when nobody entered', async () => {
      clock.set(END.getTime());
      expect((await service.detail(null, 'ch-1')).favourites).toEqual([]);
    });
  });

  describe('moderator actions', () => {
    const dto = {
      title: 'Spring',
      theme: 'Flowers',
      description: '',
      startsAt: '2027-03-01T00:00:00Z',
      endsAt: '2027-03-31T00:00:00Z',
    };

    it('creates with the default limit and no craft restriction, stored as UTC dates', async () => {
      prisma.challenge.findUnique.mockResolvedValue(challengeRow({ id: 'ch-new' }));
      const detail = await service.create('mod', dto);
      expect(prisma.challenge.create).toHaveBeenCalledWith({
        data: {
          title: 'Spring',
          theme: 'Flowers',
          description: '',
          allowedCrafts: [],
          maxEntriesPerUser: 1,
          startsAt: new Date('2027-03-01T00:00:00Z'),
          endsAt: new Date('2027-03-31T00:00:00Z'),
          createdById: 'mod',
        },
        select: { id: true },
      });
      expect(detail.canEdit).toBe(true);
    });

    it('stores a local-time offset as the same instant in UTC', async () => {
      await service.create('mod', {
        ...dto,
        startsAt: '2027-03-01T09:00:00+02:00',
        endsAt: '2027-03-02T09:00:00+02:00',
      });
      expect(prisma.challenge.create.mock.calls[0][0].data.startsAt.toISOString()).toBe(
        '2027-03-01T07:00:00.000Z',
      );
    });

    it('refuses an end on or before the start, or already past', async () => {
      expect(await statusOf(service.create('mod', { ...dto, endsAt: dto.startsAt }))).toBe(400);
      expect(
        await statusOf(
          service.create('mod', {
            ...dto,
            startsAt: '2026-11-01T00:00:00Z',
            endsAt: '2026-12-01T00:00:00Z',
          }),
        ),
      ).toBe(400);
    });

    it('edits text at any time but locks the dates of an ended challenge', async () => {
      clock.set(END.getTime() + 1);
      await service.update('mod', 'ch-1', { title: 'New title' });
      expect(prisma.challenge.update).toHaveBeenCalledWith({
        where: { id: 'ch-1' },
        data: { title: 'New title' },
      });
      expect(
        await statusOf(service.update('mod', 'ch-1', { endsAt: '2027-06-01T00:00:00Z' })),
      ).toBe(403);
    });

    it('checks the combined dates when only one changes', async () => {
      expect(
        await statusOf(service.update('mod', 'ch-1', { endsAt: '2026-11-01T00:00:00Z' })),
      ).toBe(400);
    });

    it('only moderators see canEdit', async () => {
      expect((await service.detail('bob', 'ch-1')).canEdit).toBe(false);
      expect((await service.detail('admin', 'ch-1')).canEdit).toBe(true);
      expect((await service.detail(null, 'ch-1')).canEdit).toBe(false);
    });

    it('404s an unknown challenge', async () => {
      prisma.challenge.findUnique.mockResolvedValueOnce(null);
      expect(await statusOf(service.remove('nope'))).toBe(404);
    });
  });
});
