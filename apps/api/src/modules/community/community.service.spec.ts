import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';

import {
  COMMENT_EDIT_WINDOW_MS,
  COMMENT_MAX_LENGTH,
  COMMENT_REPORT_HIDE_THRESHOLD,
  DELETED_USER_NAME,
  PATTERN_AUTHOR_NAME,
} from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { decodeNewestFirstCursor } from './comment-cursor';
import {
  COMMENT_RATE_LIMIT,
  COMMENT_RATE_WINDOW_MS,
  CommunityRateLimits,
  LIKE_TOGGLE_WINDOW_MS,
} from './community-rate-limits';
import { CommunityService } from './community.service';

const TOKEN = 'A'.repeat(32);
const T0 = new Date('2026-12-10T12:00:00.000Z').getTime();

function listing(overrides: Record<string, unknown> = {}) {
  return { creditName: 'Rosa' as string | null, hiddenAt: null as Date | null, ...overrides };
}

function sharedPattern(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pattern-1',
    likeCount: 2,
    commentsEnabled: true,
    project: { userId: 'owner' },
    galleryListing: listing() as ReturnType<typeof listing> | null,
    ...overrides,
  };
}

function commentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'comment-1',
    patternId: 'pattern-1',
    authorId: 'alice' as string | null,
    body: 'Lovely colours',
    createdAt: new Date(T0 - 60_000),
    editedAt: null as Date | null,
    hiddenAt: null as Date | null,
    removedAt: null as Date | null,
    author: { name: 'Alice' } as { name: string } | null,
    ...overrides,
  };
}

function commentWithPattern(
  overrides: Record<string, unknown> = {},
  pattern: Record<string, unknown> = {},
) {
  return { ...commentRow(overrides), pattern: sharedPattern(pattern) };
}

async function expectStatus(promise: Promise<unknown>, status: number): Promise<void> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  expect((error as HttpException).getStatus()).toBe(status);
}

describe('CommunityService', () => {
  let service: CommunityService;
  let now: number;
  let prisma: {
    $transaction: jest.Mock;
    pattern: { findUnique: jest.Mock };
    patternLike: {
      findUnique: jest.Mock;
      createMany: jest.Mock;
      deleteMany: jest.Mock;
      findMany: jest.Mock;
    };
    patternComment: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    commentReport: { create: jest.Mock; count: jest.Mock; updateMany: jest.Mock };
    user: { findUnique: jest.Mock };
  };
  const roles: Record<string, string> = { mod: 'moderator', admin: 'admin' };

  beforeEach(() => {
    now = T0;
    jest.useFakeTimers({ now: T0 });
    prisma = {
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
      pattern: { findUnique: jest.fn() },
      patternLike: {
        findUnique: jest.fn().mockResolvedValue(null),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      patternComment: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(({ data }) =>
          Promise.resolve(
            commentRow({
              ...data,
              id: 'new-comment',
              createdAt: new Date(now),
              author: { name: 'Bob' },
            }),
          ),
        ),
        update: jest.fn(({ data }) => Promise.resolve(commentRow({ ...data }))),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn().mockResolvedValue({}),
      },
      commentReport: {
        create: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(1),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      user: {
        findUnique: jest.fn(({ where }) =>
          Promise.resolve({ role: roles[where.id as string] ?? 'user' }),
        ),
      },
    };
    service = new CommunityService(
      prisma as unknown as PrismaService,
      CommunityRateLimits.withClock(() => now),
    );
  });

  afterEach(() => jest.useRealTimers());

  /** Moves both the service clock (Date.now) and the limiter clock. */
  const advance = (ms: number) => {
    now += ms;
    jest.setSystemTime(now);
  };

  describe('likes', () => {
    const withFreshCount = (likeCount: number) => {
      prisma.pattern.findUnique.mockImplementation(({ select }) =>
        Promise.resolve(select.project ? sharedPattern() : { likeCount }),
      );
    };

    it('liking twice keeps one like and the same count (idempotent)', async () => {
      withFreshCount(3);
      const first = await service.setLike('bob', TOKEN, true);
      advance(LIKE_TOGGLE_WINDOW_MS);
      const second = await service.setLike('bob', TOKEN, true);

      expect(first).toEqual({ liked: true, likeCount: 3, canLike: true });
      expect(second).toEqual(first);
      expect(prisma.patternLike.createMany).toHaveBeenCalledTimes(2);
      for (const [args] of prisma.patternLike.createMany.mock.calls) {
        expect(args).toEqual({
          data: [{ patternId: 'pattern-1', userId: 'bob' }],
          skipDuplicates: true,
        });
      }
    });

    it('unliking deletes only the caller’s like, and is a no-op when not liked', async () => {
      withFreshCount(1);
      prisma.patternLike.deleteMany.mockResolvedValueOnce({ count: 0 });
      const state = await service.setLike('bob', TOKEN, false);
      expect(prisma.patternLike.deleteMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', userId: 'bob' },
      });
      expect(state).toEqual({ liked: false, likeCount: 1, canLike: true });
    });

    it('reads the count from the pattern (kept by the database trigger), not from the app', async () => {
      withFreshCount(42);
      expect((await service.setLike('bob', TOKEN, true)).likeCount).toBe(42);
      expect(prisma.pattern.findUnique).toHaveBeenLastCalledWith({
        where: { id: 'pattern-1' },
        select: { likeCount: true },
      });
    });

    it('refuses owners liking their own pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern());
      await expect(service.setLike('owner', TOKEN, true)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.patternLike.createMany).not.toHaveBeenCalled();
    });

    it('only takes likes on gallery listings that are not under review', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ galleryListing: null }));
      await expect(service.setLike('bob', TOKEN, true)).rejects.toBeInstanceOf(ForbiddenException);
      prisma.pattern.findUnique.mockResolvedValueOnce(
        sharedPattern({ galleryListing: listing({ hiddenAt: new Date() }) }),
      );
      await expect(service.setLike('bob', TOKEN, true)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.patternLike.createMany).not.toHaveBeenCalled();
    });

    it('still lets people take back a like once the pattern left the gallery', async () => {
      prisma.pattern.findUnique
        .mockResolvedValueOnce(sharedPattern({ galleryListing: null }))
        .mockResolvedValueOnce({ likeCount: 0 });
      const state = await service.setLike('bob', TOKEN, false);
      expect(state).toEqual({ liked: false, likeCount: 0, canLike: false });
    });

    it('404s malformed and unknown tokens', async () => {
      await expect(service.setLike('bob', 'nope', true)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.pattern.findUnique).not.toHaveBeenCalled();
      prisma.pattern.findUnique.mockResolvedValueOnce(null);
      await expect(service.likeState('bob', TOKEN)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('allows one like toggle per second per user and pattern', async () => {
      withFreshCount(1);
      await service.setLike('bob', TOKEN, true);
      await expectStatus(service.setLike('bob', TOKEN, false), 429);
      // Someone else, or the same person on another pattern, is not held up.
      await expect(service.setLike('carol', TOKEN, true)).resolves.toMatchObject({
        liked: true,
      });
      prisma.pattern.findUnique.mockImplementation(({ select }) =>
        Promise.resolve(select.project ? sharedPattern({ id: 'pattern-2' }) : { likeCount: 1 }),
      );
      await expect(service.setLike('bob', TOKEN, true)).resolves.toMatchObject({ liked: true });

      advance(LIKE_TOGGLE_WINDOW_MS);
      withFreshCount(0);
      await expect(service.setLike('bob', TOKEN, false)).resolves.toMatchObject({ liked: false });
    });

    it('reports the viewer’s like state', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ likeCount: 5 }));
      prisma.patternLike.findUnique.mockResolvedValueOnce({ patternId: 'pattern-1' });
      expect(await service.likeState('bob', TOKEN)).toEqual({
        liked: true,
        likeCount: 5,
        canLike: true,
      });
      expect(prisma.patternLike.findUnique).toHaveBeenCalledWith({
        where: { patternId_userId: { patternId: 'pattern-1', userId: 'bob' } },
      });
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern());
      expect((await service.likeState('owner', TOKEN)).canLike).toBe(false);
    });

    describe('who liked (owner only)', () => {
      beforeEach(() => {
        prisma.pattern.findUnique.mockResolvedValue({ likeCount: 3, project: { userId: 'owner' } });
      });

      it('lists display names only, newest first, paged', async () => {
        prisma.patternLike.findMany.mockResolvedValueOnce([
          { createdAt: new Date(T0), user: { name: 'Bob' } },
          { createdAt: new Date(T0 - 1000), user: { name: 'Carol' } },
          { createdAt: new Date(T0 - 2000), user: { name: 'Dan' } },
        ]);
        const page = await service.likers('owner', 'pattern-1', { limit: 2 });
        const args = prisma.patternLike.findMany.mock.calls[0][0];
        expect(args.select).toEqual({ createdAt: true, user: { select: { name: true } } });
        expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { userId: 'desc' }]);
        expect(page.items).toEqual([
          { name: 'Bob', likedAt: new Date(T0).toISOString() },
          { name: 'Carol', likedAt: new Date(T0 - 1000).toISOString() },
        ]);
        expect(page.likeCount).toBe(3);
        expect(page.nextCursor).not.toBeNull();

        await service.likers('owner', 'pattern-1', { limit: 2, cursor: page.nextCursor! });
        expect(prisma.patternLike.findMany.mock.calls[1][0].skip).toBe(2);
      });

      it('is forbidden to everyone else and 404s unknown patterns', async () => {
        await expect(service.likers('bob', 'pattern-1', {})).rejects.toBeInstanceOf(
          ForbiddenException,
        );
        prisma.pattern.findUnique.mockResolvedValueOnce(null);
        await expect(service.likers('owner', 'missing', {})).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expect(prisma.patternLike.findMany).not.toHaveBeenCalled();
      });

      it('rejects forged cursors', async () => {
        await expect(
          service.likers('owner', 'pattern-1', { cursor: 'xyz' }),
        ).rejects.toBeInstanceOf(BadRequestException);
      });
    });
  });

  describe('comments: posting', () => {
    beforeEach(() => prisma.pattern.findUnique.mockResolvedValue(sharedPattern()));

    it('stores the trimmed text and returns the public view', async () => {
      const comment = await service.createComment('bob', TOKEN, '  <b>Nice</b>\r\nwork  ');
      expect(prisma.patternComment.create).toHaveBeenCalledWith({
        data: { patternId: 'pattern-1', authorId: 'bob', body: '<b>Nice</b>\nwork' },
        include: { author: { select: { name: true } } },
      });
      // Stored and returned as text; the web app renders it as text, never as HTML.
      expect(comment.body).toBe('<b>Nice</b>\nwork');
      expect(comment.mine).toBe(true);
      expect(comment.authorName).toBe('Bob');
      expect(comment.editableUntil).toBe(new Date(T0 + COMMENT_EDIT_WINDOW_MS).toISOString());
    });

    it.each([
      ['empty', ''],
      ['only whitespace', ' \n\t '],
      ['too long', 'x'.repeat(COMMENT_MAX_LENGTH + 1)],
      ['a NUL character', 'a\u0000b'],
    ])('rejects a comment that is %s', async (_name, body) => {
      await expect(service.createComment('bob', TOKEN, body)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.patternComment.create).not.toHaveBeenCalled();
    });

    it('counts characters, not UTF-16 units, and allows exactly the maximum', async () => {
      await service.createComment('bob', TOKEN, '🧵'.repeat(COMMENT_MAX_LENGTH));
      await service.createComment('carol', TOKEN, ` ${'x'.repeat(COMMENT_MAX_LENGTH)} `);
      expect(prisma.patternComment.create).toHaveBeenCalledTimes(2);
    });

    it('refuses when the owner turned comments off', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ commentsEnabled: false }));
      await expect(service.createComment('bob', TOKEN, 'Hi')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.patternComment.create).not.toHaveBeenCalled();
    });

    it('refuses link-only shares and listings under review', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ galleryListing: null }));
      await expect(service.createComment('bob', TOKEN, 'Hi')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      prisma.pattern.findUnique.mockResolvedValueOnce(
        sharedPattern({ galleryListing: listing({ hiddenAt: new Date() }) }),
      );
      await expect(service.createComment('bob', TOKEN, 'Hi')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it(`allows ${COMMENT_RATE_LIMIT} comments a minute per user, then answers 429`, async () => {
      for (let i = 0; i < COMMENT_RATE_LIMIT; i++) {
        await service.createComment('bob', TOKEN, `Comment ${i}`);
      }
      await expectStatus(service.createComment('bob', TOKEN, 'One more'), 429);
      // Other people are not affected.
      await expect(service.createComment('carol', TOKEN, 'Hello')).resolves.toBeDefined();
      advance(COMMENT_RATE_WINDOW_MS);
      await expect(service.createComment('bob', TOKEN, 'Later')).resolves.toBeDefined();
    });

    it('does not use up the rate limit on invalid comments', async () => {
      for (let i = 0; i < COMMENT_RATE_LIMIT + 2; i++) {
        await expect(service.createComment('bob', TOKEN, ' ')).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }
      await expect(service.createComment('bob', TOKEN, 'Real one')).resolves.toBeDefined();
    });
  });

  describe('comments: listing', () => {
    beforeEach(() => prisma.pattern.findUnique.mockResolvedValue(sharedPattern()));

    it('lists visible comments newest first with a cursor', async () => {
      prisma.patternComment.findMany.mockResolvedValueOnce([
        commentRow({ id: 'c3', createdAt: new Date(T0 - 1000) }),
        commentRow({ id: 'c2', createdAt: new Date(T0 - 2000) }),
        commentRow({ id: 'c1', createdAt: new Date(T0 - 3000) }),
      ]);
      const page = await service.listComments(null, TOKEN, { limit: 2 });
      const args = prisma.patternComment.findMany.mock.calls[0][0];
      expect(args.where.AND).toEqual([
        { patternId: 'pattern-1' },
        { hiddenAt: null },
        { removedAt: null },
      ]);
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect(args.take).toBe(3);
      expect(page.items.map((c) => c.id)).toEqual(['c3', 'c2']);
      expect(decodeNewestFirstCursor(page.nextCursor!)).toEqual({
        at: new Date(T0 - 2000).toISOString(),
        id: 'c2',
      });

      prisma.patternComment.findMany.mockResolvedValueOnce([]);
      await service.listComments(null, TOKEN, { limit: 2, cursor: page.nextCursor! });
      expect(prisma.patternComment.findMany.mock.calls[1][0].where.AND).toContainEqual({
        OR: [
          { createdAt: { lt: new Date(T0 - 2000) } },
          { createdAt: new Date(T0 - 2000), id: { lt: 'c2' } },
        ],
      });
    });

    it('returns nothing and no query when comments are off or the pattern is not in the gallery', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ commentsEnabled: false }));
      expect(await service.listComments('bob', TOKEN, {})).toEqual({
        items: [],
        nextCursor: null,
        commentsEnabled: false,
        canComment: false,
      });
      prisma.pattern.findUnique.mockResolvedValueOnce(sharedPattern({ galleryListing: null }));
      expect((await service.listComments('bob', TOKEN, {})).commentsEnabled).toBe(false);
      expect(prisma.patternComment.findMany).not.toHaveBeenCalled();
    });

    it('builds public comments without ids, emails or the owner’s account name', async () => {
      prisma.patternComment.findMany.mockResolvedValueOnce([
        commentRow({
          id: 'c1',
          authorId: 'alice',
          author: { name: 'Alice', email: 'alice@example.com', id: 'alice' },
        }),
        commentRow({ id: 'c2', authorId: 'owner', author: { name: 'Owner Account Name' } }),
        commentRow({ id: 'c3', authorId: null, author: null }),
      ]);
      const page = await service.listComments(null, TOKEN, {});
      expect(Object.keys(page.items[0]).sort()).toEqual(
        [
          'authorName',
          'body',
          'byPatternAuthor',
          'canDelete',
          'canReport',
          'createdAt',
          'editableUntil',
          'editedAt',
          'id',
          'mine',
        ].sort(),
      );
      const json = JSON.stringify(page);
      for (const secret of [
        'alice@example.com',
        '"alice"',
        'Owner Account Name',
        'owner',
        'pattern-1',
      ]) {
        expect(json).not.toContain(secret);
      }
      expect(page.items.map((c) => [c.authorName, c.byPatternAuthor])).toEqual([
        ['Alice', false],
        ['Rosa', true],
        [DELETED_USER_NAME, false],
      ]);
      expect(page.canComment).toBe(false);
    });

    it('names the pattern’s author generically when the listing has no credit name', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        sharedPattern({ galleryListing: listing({ creditName: null }) }),
      );
      prisma.patternComment.findMany.mockResolvedValueOnce([
        commentRow({ authorId: 'owner', author: { name: 'Owner Account Name' } }),
      ]);
      const page = await service.listComments(null, TOKEN, {});
      expect(page.items[0].authorName).toBe(PATTERN_AUTHOR_NAME);
    });

    it.each([
      ['an anonymous visitor', null, { canDelete: false, canReport: false, mine: false }],
      ['the author', 'alice', { canDelete: true, canReport: false, mine: true }],
      ['the pattern owner', 'owner', { canDelete: true, canReport: true, mine: false }],
      ['a moderator', 'mod', { canDelete: true, canReport: true, mine: false }],
      ['an admin', 'admin', { canDelete: true, canReport: true, mine: false }],
      ['someone else', 'bob', { canDelete: false, canReport: true, mine: false }],
    ])('tells %s what they may do', async (_who, viewer, expected) => {
      prisma.patternComment.findMany.mockResolvedValueOnce([commentRow()]);
      const page = await service.listComments(viewer, TOKEN, {});
      expect(page.items[0]).toMatchObject(expected);
      expect(page.canComment).toBe(viewer !== null);
    });

    it('offers editing to the author only within the edit window', async () => {
      prisma.patternComment.findMany.mockResolvedValue([commentRow({ createdAt: new Date(T0) })]);
      expect((await service.listComments('alice', TOKEN, {})).items[0].editableUntil).toBe(
        new Date(T0 + COMMENT_EDIT_WINDOW_MS).toISOString(),
      );
      advance(COMMENT_EDIT_WINDOW_MS + 1);
      expect((await service.listComments('alice', TOKEN, {})).items[0].editableUntil).toBeNull();
    });
  });

  describe('comments: editing', () => {
    it('lets the author edit within 15 minutes and marks it edited', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({ createdAt: new Date(T0 - COMMENT_EDIT_WINDOW_MS + 1000) }),
      );
      const updated = await service.updateComment('alice', 'comment-1', '  Better words ');
      expect(prisma.patternComment.update).toHaveBeenCalledWith({
        where: { id: 'comment-1' },
        data: { body: 'Better words', editedAt: new Date(T0) },
        include: { author: { select: { name: true } } },
      });
      expect(updated.editedAt).toBe(new Date(T0).toISOString());
    });

    it('refuses after the edit window', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({ createdAt: new Date(T0 - COMMENT_EDIT_WINDOW_MS - 1) }),
      );
      await expect(service.updateComment('alice', 'comment-1', 'Late')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.patternComment.update).not.toHaveBeenCalled();
    });

    it.each(['owner', 'mod', 'bob'])('refuses %s editing someone else’s comment', async (who) => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(commentWithPattern());
      await expect(service.updateComment(who, 'comment-1', 'Mine now')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.patternComment.update).not.toHaveBeenCalled();
    });

    it('refuses editing a comment hidden pending review, or once comments are off', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({ hiddenAt: new Date() }),
      );
      await expect(service.updateComment('alice', 'comment-1', 'Sneaky')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({}, { commentsEnabled: false }),
      );
      await expect(service.updateComment('alice', 'comment-1', 'Hi')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('validates the new text and counts edits against the rate limit', async () => {
      prisma.patternComment.findUnique.mockResolvedValue(commentWithPattern());
      await expect(service.updateComment('alice', 'comment-1', '   ')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      for (let i = 0; i < COMMENT_RATE_LIMIT; i++) {
        await service.updateComment('alice', 'comment-1', `Edit ${i}`);
      }
      await expectStatus(service.updateComment('alice', 'comment-1', 'Again'), 429);
    });

    it('404s missing and moderator-removed comments', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(null);
      await expect(service.updateComment('alice', 'x', 'Hi')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({ removedAt: new Date() }),
      );
      await expect(service.updateComment('alice', 'comment-1', 'Hi')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('comments: deleting', () => {
    beforeEach(() => prisma.patternComment.findUnique.mockResolvedValue(commentWithPattern()));

    it('lets the author delete their comment at any time', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(
        commentWithPattern({ createdAt: new Date(T0 - 30 * 24 * 3600_000) }),
      );
      await service.deleteComment('alice', 'comment-1');
      expect(prisma.patternComment.delete).toHaveBeenCalledWith({ where: { id: 'comment-1' } });
    });

    it('lets the pattern owner delete comments on their pattern', async () => {
      await service.deleteComment('owner', 'comment-1');
      expect(prisma.patternComment.delete).toHaveBeenCalledWith({ where: { id: 'comment-1' } });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it.each(['mod', 'admin'])(
      'lets a %s remove any comment, closing its open reports for the audit trail',
      async (who) => {
        await service.deleteComment(who, 'comment-1');
        expect(prisma.patternComment.delete).not.toHaveBeenCalled();
        expect(prisma.patternComment.update).toHaveBeenCalledWith({
          where: { id: 'comment-1' },
          data: { removedAt: new Date(T0) },
        });
        expect(prisma.commentReport.updateMany).toHaveBeenCalledWith({
          where: { commentId: 'comment-1', status: 'open' },
          data: { status: 'actioned', resolvedAt: new Date(T0), resolvedById: who },
        });
        expect(prisma.$transaction).toHaveBeenCalled();
      },
    );

    it('refuses anyone else', async () => {
      await expect(service.deleteComment('bob', 'comment-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.patternComment.delete).not.toHaveBeenCalled();
      expect(prisma.patternComment.update).not.toHaveBeenCalled();
    });
  });

  describe('comments: reports', () => {
    beforeEach(() => prisma.patternComment.findUnique.mockResolvedValue(commentWithPattern()));

    it('records a report with the pattern report reasons', async () => {
      const result = await service.reportComment('bob', 'comment-1', {
        reason: 'spam',
        details: '  buy my stuff ',
      });
      expect(prisma.commentReport.create).toHaveBeenCalledWith({
        data: {
          commentId: 'comment-1',
          reporterId: 'bob',
          reason: 'spam',
          details: 'buy my stuff',
        },
      });
      expect(result).toEqual({ received: true, hiddenPendingReview: false });
      expect(prisma.patternComment.updateMany).not.toHaveBeenCalled();
    });

    it(`hides the comment at ${COMMENT_REPORT_HIDE_THRESHOLD} open reports`, async () => {
      prisma.commentReport.count.mockResolvedValueOnce(COMMENT_REPORT_HIDE_THRESHOLD);
      const result = await service.reportComment('bob', 'comment-1', { reason: 'inappropriate' });
      expect(prisma.patternComment.updateMany).toHaveBeenCalledWith({
        where: { id: 'comment-1', hiddenAt: null },
        data: { hiddenAt: new Date(T0) },
      });
      expect(result.hiddenPendingReview).toBe(true);
    });

    it('allows one report per user per comment', async () => {
      prisma.commentReport.create.mockRejectedValueOnce({ code: 'P2002' });
      await expect(
        service.reportComment('bob', 'comment-1', { reason: 'spam' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses reporting your own comment', async () => {
      await expect(
        service.reportComment('alice', 'comment-1', { reason: 'spam' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.commentReport.create).not.toHaveBeenCalled();
    });
  });
});
