import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  EncodedRow,
  ModerationListingState,
  ModerationPatternView,
  ModerationQueueItem,
  ModerationQueuePage,
  ModerationReport,
  PaletteEntry,
  PatternType,
  ReportReason,
  ResolveReportsResult,
} from '@hobbygrid/types';
import { MODERATION_REPORTS_PER_ITEM, REPORT_HIDE_THRESHOLD } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { buildPatternPreview } from '../sharing/pattern-preview';
import type { GalleryListingRow, SharedPatternRow } from '../sharing/public-pattern.mapper';
import { toPublicPattern } from '../sharing/public-pattern.mapper';
import type { ResolveReportsDto } from './dto/resolve-reports.dto';
import {
  buildModerationQueueQuery,
  encodeModerationCursor,
  MODERATION_DEFAULT_PAGE_SIZE,
  MODERATION_MAX_PAGE_SIZE,
} from './moderation-queue';

/** The delegates the resolution transaction uses. */
type ModerationTx = Pick<
  PrismaService,
  'pattern' | 'patternReport' | 'galleryListing' | 'challengeEntry'
>;

/** Open reports loaded for the single-pattern review view. */
const REPORTS_PER_VIEW = 100;

interface ReportRow {
  id: string;
  reason: ReportReason | string;
  details: string | null;
  createdAt: Date;
}

type ReportedPatternRow = SharedPatternRow & {
  id: string;
  galleryRemovedAt: Date | null;
  galleryListing: GalleryListingRow | null;
  reports: ReportRow[];
};

interface QueueGroup {
  patternId: string;
  _count: { _all: number };
  _min: { createdAt: Date | null };
}

/**
 * Whether a listing belongs in the gallery given its open reports: the same
 * REPORT_HIDE_THRESHOLD rule that hides it when reports come in.
 */
export function listingStateFor(hasListing: boolean, openReports: number): ModerationListingState {
  if (!hasListing) return 'not_listed';
  return openReports >= REPORT_HIDE_THRESHOLD ? 'hidden' : 'published';
}

function toReport(row: ReportRow): ModerationReport {
  return {
    id: row.id,
    reason: row.reason as ReportReason,
    details: row.details,
    createdAt: row.createdAt.toISOString(),
  };
}

function currentListingState(listing: GalleryListingRow | null): ModerationListingState {
  if (!listing) return 'not_listed';
  return listing.hiddenAt ? 'hidden' : 'published';
}

/** Review of reported patterns, for moderators and admins only (see ModerationController). */
@Injectable()
export class ModerationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Patterns with open reports, oldest open report first, with those reports. */
  async queue(query: { cursor?: string; limit?: number }): Promise<ModerationQueuePage> {
    const limit = Math.min(query.limit ?? MODERATION_DEFAULT_PAGE_SIZE, MODERATION_MAX_PAGE_SIZE);
    const groups = (await this.prisma.patternReport.groupBy(
      buildModerationQueueQuery({ cursor: query.cursor, limit }),
    )) as unknown as QueueGroup[];
    const page = groups.slice(0, limit);
    if (page.length === 0) return { items: [], nextCursor: null };

    const rows = (await this.prisma.pattern.findMany({
      where: { id: { in: page.map((g) => g.patternId) } },
      include: {
        galleryListing: true,
        reports: {
          where: { status: 'open' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: MODERATION_REPORTS_PER_ITEM,
        },
      },
    })) as ReportedPatternRow[];
    const byId = new Map(rows.map((row) => [row.id, row]));

    const items: ModerationQueueItem[] = [];
    for (const group of page) {
      const row = byId.get(group.patternId);
      // Deleted between the two queries: its reports went with it.
      if (!row) continue;
      items.push({
        ...this.summary(row, group._count._all),
        preview: buildPatternPreview(
          row.grid as EncodedRow[],
          row.width,
          row.height,
          row.palette as PaletteEntry[],
        ),
      });
    }

    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        groups.length > limit && last._min.createdAt
          ? encodeModerationCursor({ at: last._min.createdAt.toISOString(), id: last.patternId })
          : null,
    };
  }

  /** One reported pattern as the public sees it, plus its open reports. */
  async view(patternId: string): Promise<ModerationPatternView> {
    const row = (await this.prisma.pattern.findUnique({
      where: { id: patternId },
      include: {
        galleryListing: true,
        reports: {
          where: { status: 'open' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: REPORTS_PER_VIEW,
        },
      },
    })) as ReportedPatternRow | null;
    if (!row) throw new NotFoundException('Pattern not found');
    const openReports = await this.prisma.patternReport.count({
      where: { patternId, status: 'open' },
    });
    return {
      ...this.summary(row, openReports),
      pattern: toPublicPattern(row, row.galleryListing),
      removedFromGallery: row.galleryRemovedAt !== null,
    };
  }

  /**
   * Resolves a pattern's open reports and records who did it and when.
   *
   * - `dismissed`: the chosen (or all) open reports are closed; the listing
   *   becomes visible again once fewer than REPORT_HIDE_THRESHOLD stay open.
   * - `removed`: every open report is marked actioned, the gallery listing is
   *   deleted, the pattern is withdrawn from any challenges it was entered
   *   in, and the owner can no longer republish. The share link keeps
   *   working unless `revokeLink` is set.
   */
  async resolve(
    moderatorId: string,
    patternId: string,
    dto: ResolveReportsDto,
  ): Promise<ResolveReportsResult> {
    const removing = dto.outcome === 'removed';
    if (removing && dto.reportIds) {
      throw new BadRequestException('Removing a pattern resolves all of its open reports');
    }
    if (!removing && dto.revokeLink) {
      throw new BadRequestException('Only removing a pattern can revoke its share link');
    }
    const revokeLink = removing && dto.revokeLink === true;
    const reportIds = dto.reportIds ? [...new Set(dto.reportIds)] : undefined;

    return this.prisma.$transaction(async (tx: ModerationTx): Promise<ResolveReportsResult> => {
      const pattern = (await tx.pattern.findUnique({
        where: { id: patternId },
        select: { id: true, galleryListing: { select: { id: true, hiddenAt: true } } },
      })) as { id: string; galleryListing: { id: string; hiddenAt: Date | null } | null } | null;
      if (!pattern) throw new NotFoundException('Pattern not found');

      const where = {
        patternId,
        status: 'open' as const,
        ...(reportIds ? { id: { in: reportIds } } : {}),
      };
      if (reportIds) {
        const found = await tx.patternReport.count({ where });
        if (found !== reportIds.length) {
          throw new ConflictException(
            'Some of these reports are not open reports on this pattern (already resolved?)',
          );
        }
      }

      const now = new Date();
      const { count } = await tx.patternReport.updateMany({
        where,
        data: {
          status: removing ? 'actioned' : 'dismissed',
          resolvedAt: now,
          resolvedById: moderatorId,
          resolutionNote: dto.note?.trim() || null,
          linkRevoked: revokeLink,
        },
      });
      if (count === 0) {
        throw new ConflictException('This pattern has no open reports (already resolved?)');
      }

      if (removing) {
        await tx.galleryListing.deleteMany({ where: { patternId } });
        await tx.challengeEntry.deleteMany({ where: { patternId } });
        await tx.pattern.update({
          where: { id: patternId },
          data: {
            galleryRemovedAt: now,
            ...(revokeLink ? { shareToken: null, sharedAt: null } : {}),
          },
        });
        return {
          resolved: count,
          openReportCount: 0,
          listing: 'not_listed',
          linkRevoked: revokeLink,
        };
      }

      const openReportCount = await tx.patternReport.count({
        where: { patternId, status: 'open' },
      });
      const listing = listingStateFor(pattern.galleryListing !== null, openReportCount);
      if (listing === 'published' && pattern.galleryListing?.hiddenAt) {
        await tx.galleryListing.update({ where: { patternId }, data: { hiddenAt: null } });
      } else if (listing === 'hidden' && !pattern.galleryListing?.hiddenAt) {
        await tx.galleryListing.update({ where: { patternId }, data: { hiddenAt: now } });
      }
      return { resolved: count, openReportCount, listing, linkRevoked: false };
    });
  }

  private summary(
    row: ReportedPatternRow,
    openReportCount: number,
  ): Omit<ModerationQueueItem, 'preview'> {
    const listing = row.galleryListing;
    return {
      patternId: row.id,
      token: row.shareToken,
      title: listing?.title ?? row.name,
      type: (listing?.craftType ?? row.type) as PatternType,
      width: row.width,
      height: row.height,
      listing: currentListingState(listing),
      openReportCount,
      oldestOpenReportAt: row.reports[0]?.createdAt.toISOString() ?? '',
      reports: row.reports.map(toReport),
    };
  }
}
