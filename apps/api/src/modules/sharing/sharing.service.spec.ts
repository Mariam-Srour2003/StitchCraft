import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { encodeGrid, REPORT_HIDE_THRESHOLD } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { decodeGalleryCursor } from './gallery-query';
import { SharingService } from './sharing.service';

const TOKEN = 'A'.repeat(32);
const OTHER_TOKEN = 'B'.repeat(32);

function patternRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pattern-1',
    projectId: 'proj-1',
    name: 'Roses',
    type: 'cross_stitch',
    width: 2,
    height: 1,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: encodeGrid([[0, null]]),
    meta: {
      createdFrom: 'conversion',
      sourceConversionJobId: 'job-secret',
      fabricCount: 14,
      progress: encodeGrid([[1, null]]),
    },
    shareToken: null as string | null,
    sharedAt: null as Date | null,
    copyCount: 0,
    likeCount: 0,
    commentsEnabled: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    project: { userId: 'owner' },
    galleryListing: null as Record<string, unknown> | null,
    ...overrides,
  };
}

function listingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'listing-1',
    patternId: 'pattern-1',
    title: 'Red roses',
    description: 'A rose',
    craftType: 'cross_stitch',
    licence: 'cc_by_4',
    creditName: 'Rosa',
    rightsConfirmedAt: new Date('2026-02-01'),
    hiddenAt: null,
    publishedAt: new Date('2026-02-01T10:00:00Z'),
    updatedAt: new Date('2026-02-01'),
    ...overrides,
  };
}

const publishDto = {
  title: 'Red roses',
  craftType: 'cross_stitch' as const,
  licence: 'cc_by_4' as const,
  rightsConfirmed: true,
};

describe('SharingService', () => {
  let service: SharingService;
  let prisma: {
    $transaction: jest.Mock;
    project: { findUnique: jest.Mock; create: jest.Mock };
    pattern: { findUnique: jest.Mock; update: jest.Mock; create: jest.Mock };
    galleryListing: {
      upsert: jest.Mock;
      deleteMany: jest.Mock;
      updateMany: jest.Mock;
      findMany: jest.Mock;
    };
    patternReport: { create: jest.Mock; count: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
      project: { findUnique: jest.fn(), create: jest.fn() },
      pattern: {
        findUnique: jest.fn(),
        update: jest.fn(({ data }) => Promise.resolve({ ...patternRow(), ...data })),
        create: jest.fn(({ data }) =>
          Promise.resolve({
            ...data,
            id: 'copy-1',
            createdAt: new Date('2026-03-01'),
            updatedAt: new Date('2026-03-01'),
          }),
        ),
      },
      galleryListing: {
        upsert: jest.fn(({ create }) => Promise.resolve(listingRow({ ...create }))),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      patternReport: { create: jest.fn().mockResolvedValue({}), count: jest.fn() },
    };
    service = new SharingService(prisma as unknown as PrismaService);
  });

  describe('share link', () => {
    it('generates a URL-safe token of at least 128 bits', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow());
      const status = await service.enableLink('owner', 'pattern-1');
      expect(status.token).toMatch(/^[A-Za-z0-9_-]{32}$/); // 32 base64url chars = 192 bits
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { shareToken: status.token, sharedAt: expect.any(Date) },
      });
    });

    it('generates a different token every time', async () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 50; i++) {
        prisma.pattern.findUnique.mockResolvedValueOnce(patternRow());
        tokens.add((await service.enableLink('owner', 'pattern-1')).token as string);
      }
      expect(tokens.size).toBe(50);
    });

    it('keeps the existing token when sharing is already on', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, sharedAt: new Date() }),
      );
      const status = await service.enableLink('owner', 'pattern-1');
      expect(status.token).toBe(TOKEN);
      expect(prisma.pattern.update).not.toHaveBeenCalled();
    });

    it('retries with a fresh token on a unique-index collision', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow());
      prisma.pattern.update.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: 'P2002' }),
      );
      const status = await service.enableLink('owner', 'pattern-1');
      expect(prisma.pattern.update).toHaveBeenCalledTimes(2);
      const [first, second] = prisma.pattern.update.mock.calls.map((c) => c[0].data.shareToken);
      expect(first).not.toBe(second);
      expect(status.token).toBe(second);
    });

    it('regenerating replaces the token so old links stop working', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow({ shareToken: TOKEN }));
      const status = await service.regenerateLink('owner', 'pattern-1');
      expect(status.token).not.toBe(TOKEN);
      expect(status.token).toMatch(/^[A-Za-z0-9_-]{32}$/);

      prisma.pattern.findUnique.mockResolvedValueOnce(null); // the old token no longer matches
      await expect(service.getPublic(TOKEN)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('revoking clears the token and removes the gallery listing', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow() }),
      );
      const status = await service.revokeLink('owner', 'pattern-1');
      expect(status).toEqual({
        token: null,
        sharedAt: null,
        listing: null,
        commentsEnabled: true,
        likeCount: 0,
      });
      expect(prisma.galleryListing.deleteMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
      });
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { shareToken: null, sharedAt: null },
      });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it.each([
      ['status', (s: SharingService) => s.status('intruder', 'pattern-1')],
      [
        'setCommentsEnabled',
        (s: SharingService) => s.setCommentsEnabled('intruder', 'pattern-1', false),
      ],
      ['enableLink', (s: SharingService) => s.enableLink('intruder', 'pattern-1')],
      ['regenerateLink', (s: SharingService) => s.regenerateLink('intruder', 'pattern-1')],
      ['revokeLink', (s: SharingService) => s.revokeLink('intruder', 'pattern-1')],
      ['publish', (s: SharingService) => s.publish('intruder', 'pattern-1', publishDto)],
      ['unpublish', (s: SharingService) => s.unpublish('intruder', 'pattern-1')],
    ])('%s is forbidden to anyone but the owner', async (_name, call) => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow({ shareToken: TOKEN }));
      await expect(call(service)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.pattern.update).not.toHaveBeenCalled();
      expect(prisma.galleryListing.upsert).not.toHaveBeenCalled();
      expect(prisma.galleryListing.deleteMany).not.toHaveBeenCalled();
    });

    it('404s for a pattern that does not exist', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(null);
      await expect(service.enableLink('owner', 'missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('public view', () => {
    it('404s malformed tokens without querying the database', async () => {
      await expect(service.getPublic('short')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getPublic('x'.repeat(31) + '!')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.pattern.findUnique).not.toHaveBeenCalled();
    });

    it('returns only public fields', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({
          shareToken: TOKEN,
          likeCount: 7,
          project: { userId: 'owner', user: { email: 'owner@example.com', name: 'Owner Name' } },
          galleryListing: listingRow(),
          likes: [{ userId: 'liker-1', user: { name: 'Liker Name' } }],
          comments: [{ id: 'c1', authorId: 'commenter-1', body: 'hi' }],
        }),
      );
      const view = await service.getPublic(TOKEN);
      expect(prisma.pattern.findUnique).toHaveBeenCalledWith({
        where: { shareToken: TOKEN },
        include: { project: { select: { userId: true } }, galleryListing: true },
      });
      expect(Object.keys(view).sort()).toEqual(
        [
          'canCopy',
          'commentsEnabled',
          'copyCount',
          'creditName',
          'description',
          'grid',
          'height',
          'licence',
          'likeCount',
          'meta',
          'palette',
          'publishedAt',
          'title',
          'token',
          'type',
          'width',
        ].sort(),
      );
      const json = JSON.stringify(view);
      for (const secret of [
        'owner@example.com',
        'Owner Name',
        'pattern-1',
        'proj-1',
        'job-secret',
        'owner',
        'liker-1',
        'Liker Name',
        'commenter-1',
      ]) {
        expect(json).not.toContain(secret);
      }
      expect(view.meta).toEqual({ fabricCount: 14 });
      expect(view.likeCount).toBe(7);
      expect(view.commentsEnabled).toBe(true);
    });

    it('reports comments as off for link-only shares and when the owner turned them off', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow({ shareToken: TOKEN }));
      expect((await service.getPublic(TOKEN)).commentsEnabled).toBe(false);
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, commentsEnabled: false, galleryListing: listingRow() }),
      );
      expect((await service.getPublic(TOKEN)).commentsEnabled).toBe(false);
    });
  });

  describe('publish', () => {
    it('requires the rights confirmation', async () => {
      await expect(
        service.publish('owner', 'pattern-1', { ...publishDto, rightsConfirmed: false }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.galleryListing.upsert).not.toHaveBeenCalled();
    });

    it('refuses to republish a pattern a moderator removed from the gallery', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ galleryRemovedAt: new Date('2026-12-09') }),
      );
      await expect(service.publish('owner', 'pattern-1', publishDto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.galleryListing.upsert).not.toHaveBeenCalled();
    });

    it('creates a share token if needed and upserts the listing', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow());
      prisma.patternReport.count.mockResolvedValueOnce(0);
      const status = await service.publish('owner', 'pattern-1', {
        ...publishDto,
        description: '  ',
        creditName: ' Rosa ',
      });
      expect(status.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      const args = prisma.galleryListing.upsert.mock.calls[0][0];
      expect(args.where).toEqual({ patternId: 'pattern-1' });
      expect(args.create).toMatchObject({
        patternId: 'pattern-1',
        title: 'Red roses',
        description: null,
        creditName: 'Rosa',
        licence: 'cc_by_4',
        hiddenAt: null,
        rightsConfirmedAt: expect.any(Date),
      });
      expect(status.listing?.hiddenPendingReview).toBe(false);
    });

    it('stays hidden when re-published while enough reports are still open', async () => {
      const hiddenAt = new Date('2026-02-02');
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow({ hiddenAt }) }),
      );
      prisma.patternReport.count.mockResolvedValueOnce(REPORT_HIDE_THRESHOLD);
      const status = await service.publish('owner', 'pattern-1', publishDto);
      expect(prisma.galleryListing.upsert.mock.calls[0][0].update.hiddenAt).toBe(hiddenAt);
      expect(status.listing?.hiddenPendingReview).toBe(true);
    });

    it('unpublishing deletes the listing but keeps the link', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow() }),
      );
      const status = await service.unpublish('owner', 'pattern-1');
      expect(prisma.galleryListing.deleteMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
      });
      expect(status.token).toBe(TOKEN);
      expect(status.listing).toBeNull();
    });
  });

  describe('comments setting', () => {
    it('lets the owner turn comments off and on', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow(), likeCount: 4 }),
      );
      const status = await service.setCommentsEnabled('owner', 'pattern-1', false);
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { commentsEnabled: false },
      });
      expect(status.commentsEnabled).toBe(false);
      expect(status.likeCount).toBe(4);
    });
  });

  describe('copy', () => {
    it.each(['cc_by_4', 'cc_by_nc_4', 'cc0'])('allows copying under %s', async (licence) => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow({ licence }) }),
      );
      prisma.project.create.mockResolvedValueOnce({ id: 'new-proj', userId: 'visitor' });
      const copy = await service.copy('visitor', TOKEN, {});
      expect(copy.id).toBe('copy-1');
      expect(copy.projectId).toBe('new-proj');
    });

    it('refuses to copy a view-only (all rights reserved) pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({
          shareToken: TOKEN,
          galleryListing: listingRow({ licence: 'all_rights_reserved' }),
        }),
      );
      await expect(service.copy('visitor', TOKEN, {})).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.pattern.create).not.toHaveBeenCalled();
    });

    it('copies grid and palette with credit, without private meta, and counts the copy', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(
        patternRow({ shareToken: TOKEN, galleryListing: listingRow() }),
      );
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'mine', userId: 'visitor' });
      const copy = await service.copy('visitor', TOKEN, { projectId: 'mine' });

      const data = prisma.pattern.create.mock.calls[0][0].data;
      expect(data.projectId).toBe('mine');
      expect(data.grid).toEqual(encodeGrid([[0, null]]));
      expect(data.copiedFromPatternId).toBe('pattern-1');
      expect(copy.meta).toEqual({
        createdFrom: 'copy',
        fabricCount: 14,
        copiedFrom: {
          title: 'Red roses',
          creditName: 'Rosa',
          licence: 'cc_by_4',
          sourcePath: `/p/${TOKEN}`,
        },
      });
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { copyCount: { increment: 1 } },
      });
    });

    it('allows copying a link-only share (no licence) but not into someone else’s project', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow({ shareToken: TOKEN }));
      prisma.project.findUnique.mockResolvedValueOnce({ id: 'theirs', userId: 'someone' });
      await expect(service.copy('visitor', TOKEN, { projectId: 'theirs' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.pattern.create).not.toHaveBeenCalled();
    });

    it('does not count the owner copying their own pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow({ shareToken: TOKEN }));
      prisma.project.create.mockResolvedValueOnce({ id: 'p', userId: 'owner' });
      await service.copy('owner', TOKEN, {});
      expect(prisma.pattern.update).not.toHaveBeenCalled();
    });
  });

  describe('report', () => {
    const shared = () =>
      patternRow({ id: 'pattern-1', shareToken: OTHER_TOKEN, galleryListing: listingRow() });

    it('records a report', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(shared());
      prisma.patternReport.count.mockResolvedValueOnce(1);
      const result = await service.report('visitor', OTHER_TOKEN, {
        reason: 'spam',
        details: ' ads ',
      });
      expect(prisma.patternReport.create).toHaveBeenCalledWith({
        data: { patternId: 'pattern-1', reporterId: 'visitor', reason: 'spam', details: 'ads' },
      });
      expect(result).toEqual({ received: true, hiddenFromGallery: false });
      expect(prisma.galleryListing.updateMany).not.toHaveBeenCalled();
    });

    it(`hides the listing at ${REPORT_HIDE_THRESHOLD} open reports`, async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(shared());
      prisma.patternReport.count.mockResolvedValueOnce(REPORT_HIDE_THRESHOLD);
      const result = await service.report('visitor', OTHER_TOKEN, { reason: 'copyright' });
      expect(prisma.patternReport.count).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', status: 'open' },
      });
      expect(prisma.galleryListing.updateMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', hiddenAt: null },
        data: { hiddenAt: expect.any(Date) },
      });
      expect(result.hiddenFromGallery).toBe(true);
    });

    it('allows one report per user per pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(shared());
      prisma.patternReport.create.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: 'P2002' }),
      );
      await expect(
        service.report('visitor', OTHER_TOKEN, { reason: 'spam' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.patternReport.count).not.toHaveBeenCalled();
    });

    it('refuses owners reporting their own pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(shared());
      await expect(service.report('owner', OTHER_TOKEN, { reason: 'spam' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('gallery', () => {
    const row = (id: string, publishedAt: string, copyCount: number, likeCount = 0) => ({
      ...listingRow({ id, publishedAt: new Date(publishedAt) }),
      pattern: { ...patternRow({ shareToken: TOKEN, copyCount, likeCount }) },
    });

    it('lists visible listings newest first and hands out a cursor when there is more', async () => {
      prisma.galleryListing.findMany.mockResolvedValueOnce([
        row('c', '2026-03-03T00:00:00Z', 0),
        row('b', '2026-03-02T00:00:00Z', 5),
        row('a', '2026-03-01T00:00:00Z', 2),
      ]);
      const page = await service.gallery({ limit: 2 });

      const args = prisma.galleryListing.findMany.mock.calls[0][0];
      expect(args.take).toBe(3);
      expect(args.orderBy).toEqual([{ publishedAt: 'desc' }, { id: 'desc' }]);
      expect(args.where.AND).toEqual(
        expect.arrayContaining([{ hiddenAt: null }, { pattern: { shareToken: { not: null } } }]),
      );
      expect(page.items.map((i) => i.publishedAt)).toEqual([
        '2026-03-03T00:00:00.000Z',
        '2026-03-02T00:00:00.000Z',
      ]);
      expect(page.items[0].preview.colors).toEqual(['#ff0000']);
      expect(decodeGalleryCursor(page.nextCursor as string, 'newest')).toEqual({
        s: 'newest',
        v: '2026-03-02T00:00:00.000Z',
        id: 'b',
      });
    });

    it('returns no cursor on the last page', async () => {
      prisma.galleryListing.findMany.mockResolvedValueOnce([row('a', '2026-03-01T00:00:00Z', 0)]);
      const page = await service.gallery({ limit: 2 });
      expect(page.nextCursor).toBeNull();
      expect(page.items).toHaveLength(1);
    });

    it('filters by craft and sorts by most copied, continuing after the cursor', async () => {
      prisma.galleryListing.findMany.mockResolvedValueOnce([
        row('x', '2026-03-03T00:00:00Z', 9),
        row('y', '2026-03-03T00:00:00Z', 4),
      ]);
      const first = await service.gallery({ craft: 'fuse_bead', sort: 'most_copied', limit: 1 });
      const firstArgs = prisma.galleryListing.findMany.mock.calls[0][0];
      expect(firstArgs.where.AND).toContainEqual({ craftType: 'fuse_bead' });
      expect(firstArgs.orderBy).toEqual([{ pattern: { copyCount: 'desc' } }, { id: 'desc' }]);

      prisma.galleryListing.findMany.mockResolvedValueOnce([]);
      await service.gallery({
        craft: 'fuse_bead',
        sort: 'most_copied',
        limit: 1,
        cursor: first.nextCursor as string,
      });
      const secondArgs = prisma.galleryListing.findMany.mock.calls[1][0];
      expect(secondArgs.where.AND).toContainEqual({
        OR: [{ pattern: { copyCount: { lt: 9 } } }, { pattern: { copyCount: 9 }, id: { lt: 'x' } }],
      });
    });

    it('sorts by most liked, shows like counts and continues after the cursor', async () => {
      prisma.galleryListing.findMany.mockResolvedValueOnce([
        row('x', '2026-03-03T00:00:00Z', 0, 12),
        row('y', '2026-03-03T00:00:00Z', 0, 3),
      ]);
      const first = await service.gallery({ sort: 'most_liked', limit: 1 });
      const firstArgs = prisma.galleryListing.findMany.mock.calls[0][0];
      expect(firstArgs.orderBy).toEqual([{ pattern: { likeCount: 'desc' } }, { id: 'desc' }]);
      expect(firstArgs.include.pattern.select).toMatchObject({ likeCount: true });
      expect(first.items[0].likeCount).toBe(12);
      expect(Object.keys(first.items[0])).not.toContain('commentsEnabled');
      expect(decodeGalleryCursor(first.nextCursor as string, 'most_liked')).toEqual({
        s: 'most_liked',
        v: 12,
        id: 'x',
      });

      prisma.galleryListing.findMany.mockResolvedValueOnce([]);
      await service.gallery({ sort: 'most_liked', limit: 1, cursor: first.nextCursor as string });
      expect(prisma.galleryListing.findMany.mock.calls[1][0].where.AND).toContainEqual({
        OR: [
          { pattern: { likeCount: { lt: 12 } } },
          { pattern: { likeCount: 12 }, id: { lt: 'x' } },
        ],
      });
      await expect(
        service.gallery({ sort: 'most_copied', cursor: first.nextCursor as string }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a cursor from a different sort or a forged one', async () => {
      prisma.galleryListing.findMany.mockResolvedValueOnce([
        row('x', '2026-03-03T00:00:00Z', 9),
        row('y', '2026-03-03T00:00:00Z', 4),
      ]);
      const { nextCursor } = await service.gallery({ sort: 'newest', limit: 1 });
      await expect(
        service.gallery({ sort: 'most_copied', cursor: nextCursor as string }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.gallery({ cursor: 'not-json' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
