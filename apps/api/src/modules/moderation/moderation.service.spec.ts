import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { encodeGrid, REPORT_HIDE_THRESHOLD } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { decodeModerationCursor } from './moderation-queue';
import { listingStateFor, ModerationService } from './moderation.service';

function report(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `report-${n}`,
    reason: 'copyright',
    details: `Report ${n}`,
    createdAt: new Date(`2026-12-0${n}T10:00:00Z`),
    ...overrides,
  };
}

function listing(overrides: Record<string, unknown> = {}) {
  return {
    id: 'listing-1',
    title: 'Red roses',
    description: null,
    craftType: 'cross_stitch',
    licence: 'cc_by_4',
    creditName: null,
    publishedAt: new Date('2026-11-01T10:00:00Z'),
    hiddenAt: new Date('2026-12-03T10:00:00Z') as Date | null,
    ...overrides,
  };
}

function patternRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pattern-1',
    name: 'Roses',
    type: 'cross_stitch',
    width: 2,
    height: 1,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: encodeGrid([[0, null]]),
    meta: { fabricCount: 14, progress: encodeGrid([[1, null]]) },
    shareToken: 'A'.repeat(32) as string | null,
    copyCount: 0,
    likeCount: 0,
    commentsEnabled: true,
    galleryRemovedAt: null as Date | null,
    galleryListing: listing() as ReturnType<typeof listing> | null,
    reports: [report(1), report(2), report(3)],
    ...overrides,
  };
}

describe('listingStateFor', () => {
  it('hides at the threshold and shows below it', () => {
    expect(listingStateFor(true, REPORT_HIDE_THRESHOLD)).toBe('hidden');
    expect(listingStateFor(true, REPORT_HIDE_THRESHOLD + 4)).toBe('hidden');
    expect(listingStateFor(true, REPORT_HIDE_THRESHOLD - 1)).toBe('published');
    expect(listingStateFor(true, 0)).toBe('published');
    expect(listingStateFor(false, 10)).toBe('not_listed');
  });
});

describe('ModerationService', () => {
  let service: ModerationService;
  let prisma: {
    $transaction: jest.Mock;
    pattern: { findUnique: jest.Mock; findMany: jest.Mock; update: jest.Mock };
    patternReport: { groupBy: jest.Mock; count: jest.Mock; updateMany: jest.Mock };
    galleryListing: { update: jest.Mock; deleteMany: jest.Mock };
    challengeEntry: { deleteMany: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      // Interactive transactions run the callback against the same mock.
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      pattern: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      patternReport: {
        groupBy: jest.fn(),
        count: jest.fn(),
        updateMany: jest.fn(),
      },
      galleryListing: {
        update: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      challengeEntry: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    service = new ModerationService(prisma as unknown as PrismaService);
  });

  describe('queue', () => {
    it('groups open reports by pattern with a thumbnail and the report texts', async () => {
      prisma.patternReport.groupBy.mockResolvedValueOnce([
        { patternId: 'pattern-1', _count: { _all: 3 }, _min: { createdAt: report(1).createdAt } },
      ]);
      prisma.pattern.findMany.mockResolvedValueOnce([patternRow()]);

      const page = await service.queue({});

      expect(prisma.pattern.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['pattern-1'] } } }),
      );
      expect(page.nextCursor).toBeNull();
      expect(page.items).toHaveLength(1);
      const item = page.items[0];
      expect(item).toMatchObject({
        patternId: 'pattern-1',
        token: 'A'.repeat(32),
        title: 'Red roses',
        listing: 'hidden',
        openReportCount: 3,
        oldestOpenReportAt: '2026-12-01T10:00:00.000Z',
      });
      expect(item.reports.map((r) => r.details)).toEqual(['Report 1', 'Report 2', 'Report 3']);
      expect(item.preview.colors).toEqual(['#ff0000']);
      // Never the owner's private working state.
      expect(JSON.stringify(item)).not.toContain('progress');
    });

    it('pages by cursor after the last pattern served', async () => {
      const groups = [1, 2, 3].map((n) => ({
        patternId: `pattern-${n}`,
        _count: { _all: 1 },
        _min: { createdAt: report(n).createdAt },
      }));
      prisma.patternReport.groupBy.mockResolvedValueOnce(groups);
      prisma.pattern.findMany.mockResolvedValueOnce(
        [1, 2].map((n) => patternRow({ id: `pattern-${n}`, reports: [report(n)] })),
      );

      const page = await service.queue({ limit: 2 });

      expect(prisma.patternReport.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ take: 3 }),
      );
      expect(page.items.map((i) => i.patternId)).toEqual(['pattern-1', 'pattern-2']);
      expect(decodeModerationCursor(page.nextCursor as string)).toEqual({
        at: '2026-12-02T10:00:00.000Z',
        id: 'pattern-2',
      });
    });

    it('returns an empty page without loading patterns', async () => {
      prisma.patternReport.groupBy.mockResolvedValueOnce([]);
      await expect(service.queue({})).resolves.toEqual({ items: [], nextCursor: null });
      expect(prisma.pattern.findMany).not.toHaveBeenCalled();
    });
  });

  describe('view', () => {
    it('shows the public view of the reported pattern with its open reports', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(patternRow());
      prisma.patternReport.count.mockResolvedValueOnce(3);
      const view = await service.view('pattern-1');
      expect(view.pattern.title).toBe('Red roses');
      expect(view.pattern.meta).toEqual({ fabricCount: 14 });
      expect(view.openReportCount).toBe(3);
      expect(view.removedFromGallery).toBe(false);
    });

    it('404s for an unknown pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(null);
      await expect(service.view('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('resolve: dismissed', () => {
    const hiddenPattern = {
      id: 'pattern-1',
      galleryListing: { id: 'listing-1', hiddenAt: new Date() },
    };

    it('closes every open report, records who and when, and shows the listing again', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(hiddenPattern);
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 3 });
      prisma.patternReport.count.mockResolvedValueOnce(0);

      const result = await service.resolve('mod-1', 'pattern-1', { outcome: 'dismissed' });
      // Dismissing keeps the pattern's challenge entries.
      expect(prisma.challengeEntry.deleteMany).not.toHaveBeenCalled();

      expect(prisma.patternReport.updateMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', status: 'open' },
        data: {
          status: 'dismissed',
          resolvedAt: expect.any(Date),
          resolvedById: 'mod-1',
          resolutionNote: null,
          linkRevoked: false,
        },
      });
      expect(prisma.galleryListing.update).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
        data: { hiddenAt: null },
      });
      expect(result).toEqual({
        resolved: 3,
        openReportCount: 0,
        listing: 'published',
        linkRevoked: false,
      });
    });

    it(`keeps the listing hidden while ${REPORT_HIDE_THRESHOLD} reports stay open`, async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(hiddenPattern);
      prisma.patternReport.count
        .mockResolvedValueOnce(1) // the chosen ids are open reports on this pattern
        .mockResolvedValueOnce(REPORT_HIDE_THRESHOLD); // left open afterwards
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await service.resolve('mod-1', 'pattern-1', {
        outcome: 'dismissed',
        reportIds: ['report-1'],
        note: '  not a copy  ',
      });

      expect(prisma.patternReport.updateMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', status: 'open', id: { in: ['report-1'] } },
        data: expect.objectContaining({ resolutionNote: 'not a copy' }),
      });
      expect(prisma.galleryListing.update).not.toHaveBeenCalled();
      expect(result.listing).toBe('hidden');
      expect(result.openReportCount).toBe(REPORT_HIDE_THRESHOLD);
    });

    it(`shows the listing again once fewer than ${REPORT_HIDE_THRESHOLD} stay open`, async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(hiddenPattern);
      prisma.patternReport.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(REPORT_HIDE_THRESHOLD - 1);
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await service.resolve('mod-1', 'pattern-1', {
        outcome: 'dismissed',
        reportIds: ['report-1'],
      });

      expect(prisma.galleryListing.update).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
        data: { hiddenAt: null },
      });
      expect(result.listing).toBe('published');
    });

    it('hides a visible listing if enough reports arrived meanwhile', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce({
        id: 'pattern-1',
        galleryListing: { id: 'listing-1', hiddenAt: null },
      });
      prisma.patternReport.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(REPORT_HIDE_THRESHOLD);
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await service.resolve('mod-1', 'pattern-1', {
        outcome: 'dismissed',
        reportIds: ['report-9'],
      });
      expect(prisma.galleryListing.update).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
        data: { hiddenAt: expect.any(Date) },
      });
      expect(result.listing).toBe('hidden');
    });

    it('refuses report ids that are not open reports on this pattern', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(hiddenPattern);
      prisma.patternReport.count.mockResolvedValueOnce(1);
      await expect(
        service.resolve('mod-1', 'pattern-1', {
          outcome: 'dismissed',
          reportIds: ['report-1', 'report-of-another-pattern'],
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.patternReport.updateMany).not.toHaveBeenCalled();
    });

    it('409s when another moderator already resolved everything', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(hiddenPattern);
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.resolve('mod-1', 'pattern-1', { outcome: 'dismissed' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.galleryListing.update).not.toHaveBeenCalled();
    });

    it('cannot revoke a link', async () => {
      await expect(
        service.resolve('mod-1', 'pattern-1', { outcome: 'dismissed', revokeLink: true }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('resolve: removed', () => {
    beforeEach(() => {
      prisma.pattern.findUnique.mockResolvedValueOnce({
        id: 'pattern-1',
        galleryListing: { id: 'listing-1', hiddenAt: new Date() },
      });
      prisma.patternReport.updateMany.mockResolvedValueOnce({ count: 4 });
    });

    it('unpublishes, blocks republishing and keeps the share link', async () => {
      const result = await service.resolve('mod-1', 'pattern-1', { outcome: 'removed' });

      expect(prisma.patternReport.updateMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1', status: 'open' },
        data: expect.objectContaining({
          status: 'actioned',
          resolvedById: 'mod-1',
          linkRevoked: false,
        }),
      });
      expect(prisma.galleryListing.deleteMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
      });
      // Removed patterns leave every challenge they were entered in.
      expect(prisma.challengeEntry.deleteMany).toHaveBeenCalledWith({
        where: { patternId: 'pattern-1' },
      });
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { galleryRemovedAt: expect.any(Date) },
      });
      expect(result).toEqual({
        resolved: 4,
        openReportCount: 0,
        listing: 'not_listed',
        linkRevoked: false,
      });
    });

    it('also revokes the share link when asked', async () => {
      const result = await service.resolve('mod-1', 'pattern-1', {
        outcome: 'removed',
        revokeLink: true,
      });
      expect(prisma.patternReport.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ linkRevoked: true }) }),
      );
      expect(prisma.pattern.update).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: { galleryRemovedAt: expect.any(Date), shareToken: null, sharedAt: null },
      });
      expect(result.linkRevoked).toBe(true);
    });
  });

  it('removal answers every report, not a selection', async () => {
    await expect(
      service.resolve('mod-1', 'pattern-1', { outcome: 'removed', reportIds: ['report-1'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('404s for an unknown pattern', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce(null);
    await expect(service.resolve('mod-1', 'nope', { outcome: 'dismissed' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
