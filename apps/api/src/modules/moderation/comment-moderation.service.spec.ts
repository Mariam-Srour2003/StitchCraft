import { ConflictException, NotFoundException } from '@nestjs/common';

import { DELETED_USER_NAME } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { CommentModerationService } from './comment-moderation.service';
import { decodeModerationCursor } from './moderation-queue';

function report(n: number) {
  return {
    id: `report-${n}`,
    reason: n === 1 ? 'spam' : 'inappropriate',
    details: n === 1 ? 'Advert' : null,
    createdAt: new Date(`2026-12-0${n}T10:00:00Z`),
  };
}

function commentRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    body: `Body of ${id}`,
    createdAt: new Date('2026-11-30T10:00:00Z'),
    hiddenAt: new Date('2026-12-03T10:00:00Z') as Date | null,
    removedAt: null,
    authorId: 'alice',
    author: { name: 'Alice' } as { name: string } | null,
    pattern: {
      name: 'Roses',
      shareToken: 'A'.repeat(32) as string | null,
      galleryListing: { title: 'Red roses' } as { title: string } | null,
    },
    reports: [report(1), report(2), report(3)],
    ...overrides,
  };
}

describe('CommentModerationService', () => {
  let service: CommentModerationService;
  let prisma: {
    $transaction: jest.Mock;
    commentReport: { groupBy: jest.Mock; updateMany: jest.Mock };
    patternComment: { findMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      commentReport: {
        groupBy: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      patternComment: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ id: 'c1' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    service = new CommentModerationService(prisma as unknown as PrismaService);
  });

  const group = (commentId: string, count: number, at: string) => ({
    commentId,
    _count: { _all: count },
    _min: { createdAt: new Date(at) },
  });

  describe('queue', () => {
    it('lists reported comments oldest report first with their reports and pattern', async () => {
      prisma.commentReport.groupBy.mockResolvedValueOnce([
        group('c1', 3, '2026-12-01T10:00:00Z'),
        group('c2', 1, '2026-12-02T10:00:00Z'),
        group('c3', 1, '2026-12-03T10:00:00Z'),
      ]);
      prisma.patternComment.findMany.mockResolvedValueOnce([
        commentRow('c2', {
          hiddenAt: null,
          author: null,
          reports: [report(2)],
          pattern: { name: 'Tulips', shareToken: null, galleryListing: null },
        }),
        commentRow('c1'),
      ]);
      const page = await service.queue({ limit: 2 });

      const args = prisma.commentReport.groupBy.mock.calls[0][0];
      expect(args.by).toEqual(['commentId']);
      expect(args.where).toEqual({ status: 'open' });
      expect(args.orderBy).toEqual([{ _min: { createdAt: 'asc' } }, { commentId: 'asc' }]);
      expect(args.take).toBe(3);
      expect(prisma.patternComment.findMany.mock.calls[0][0].where).toEqual({
        id: { in: ['c1', 'c2'] },
      });

      expect(page.items).toEqual([
        {
          commentId: 'c1',
          body: 'Body of c1',
          authorName: 'Alice',
          createdAt: '2026-11-30T10:00:00.000Z',
          hiddenPendingReview: true,
          pattern: { token: 'A'.repeat(32), title: 'Red roses' },
          openReportCount: 3,
          oldestOpenReportAt: '2026-12-01T10:00:00.000Z',
          reports: [
            {
              id: 'report-1',
              reason: 'spam',
              details: 'Advert',
              createdAt: '2026-12-01T10:00:00.000Z',
            },
            {
              id: 'report-2',
              reason: 'inappropriate',
              details: null,
              createdAt: '2026-12-02T10:00:00.000Z',
            },
            {
              id: 'report-3',
              reason: 'inappropriate',
              details: null,
              createdAt: '2026-12-03T10:00:00.000Z',
            },
          ],
        },
        expect.objectContaining({
          commentId: 'c2',
          authorName: DELETED_USER_NAME,
          hiddenPendingReview: false,
          pattern: { token: null, title: 'Tulips' },
          openReportCount: 1,
        }),
      ]);
      expect(decodeModerationCursor(page.nextCursor!)).toEqual({
        at: '2026-12-02T10:00:00.000Z',
        id: 'c2',
      });
    });

    it('continues after the cursor and skips comments deleted meanwhile', async () => {
      prisma.commentReport.groupBy.mockResolvedValueOnce([
        group('gone', 1, '2026-12-01T10:00:00Z'),
      ]);
      const cursor = Buffer.from(
        JSON.stringify({ at: '2026-12-01T00:00:00.000Z', id: 'c0' }),
      ).toString('base64url');
      const page = await service.queue({ cursor });
      expect(prisma.commentReport.groupBy.mock.calls[0][0].having).toEqual({
        OR: [
          { createdAt: { _min: { gt: new Date('2026-12-01T00:00:00.000Z') } } },
          {
            AND: [
              { createdAt: { _min: { equals: new Date('2026-12-01T00:00:00.000Z') } } },
              { commentId: { gt: 'c0' } },
            ],
          },
        ],
      });
      expect(page).toEqual({ items: [], nextCursor: null });
    });

    it('returns an empty page without a second query', async () => {
      expect(await service.queue({})).toEqual({ items: [], nextCursor: null });
      expect(prisma.patternComment.findMany).not.toHaveBeenCalled();
    });
  });

  describe('resolve', () => {
    it('dismissing closes the open reports with an audit record and shows the comment again', async () => {
      const result = await service.resolve('mod-1', 'c1', { outcome: 'dismissed', note: ' ok ' });
      expect(prisma.commentReport.updateMany).toHaveBeenCalledWith({
        where: { commentId: 'c1', status: 'open' },
        data: {
          status: 'dismissed',
          resolvedAt: expect.any(Date),
          resolvedById: 'mod-1',
          resolutionNote: 'ok',
        },
      });
      expect(prisma.patternComment.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { hiddenAt: null },
      });
      expect(result).toEqual({ resolved: 3, comment: 'visible' });
    });

    it('removing actions the reports and removes the comment (kept for the audit trail)', async () => {
      const result = await service.resolve('mod-1', 'c1', { outcome: 'removed' });
      expect(prisma.commentReport.updateMany.mock.calls[0][0].data).toMatchObject({
        status: 'actioned',
        resolvedById: 'mod-1',
        resolutionNote: null,
      });
      expect(prisma.patternComment.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { removedAt: expect.any(Date) },
      });
      expect(result).toEqual({ resolved: 3, comment: 'removed' });
    });

    it('409s when someone else already resolved the reports', async () => {
      prisma.commentReport.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(service.resolve('mod-1', 'c1', { outcome: 'removed' })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.patternComment.update).not.toHaveBeenCalled();
    });

    it('404s an unknown comment', async () => {
      prisma.patternComment.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.resolve('mod-1', 'missing', { outcome: 'dismissed' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
