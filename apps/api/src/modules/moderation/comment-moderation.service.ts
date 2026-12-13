import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type {
  ModerationCommentItem,
  ModerationCommentPage,
  ReportReason,
  ResolveCommentReportsResult,
} from '@hobbygrid/types';
import { DELETED_USER_NAME, MODERATION_REPORTS_PER_ITEM } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import type { ResolveCommentReportsDto } from './dto/resolve-comment-reports.dto';
import {
  buildCommentQueueQuery,
  encodeModerationCursor,
  MODERATION_DEFAULT_PAGE_SIZE,
  MODERATION_MAX_PAGE_SIZE,
} from './moderation-queue';

type CommentModerationTx = Pick<PrismaService, 'patternComment' | 'commentReport'>;

interface QueueGroup {
  commentId: string;
  _count: { _all: number };
  _min: { createdAt: Date | null };
}

interface ReportedCommentRow {
  id: string;
  body: string;
  createdAt: Date;
  hiddenAt: Date | null;
  removedAt: Date | null;
  author: { name: string } | null;
  pattern: {
    name: string;
    shareToken: string | null;
    galleryListing: { title: string } | null;
  };
  reports: { id: string; reason: ReportReason | string; details: string | null; createdAt: Date }[];
}

/**
 * Review of reported comments, next to reported patterns in the moderation
 * queue (moderators and admins only, see ModerationController).
 */
@Injectable()
export class CommentModerationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Comments with open reports, oldest open report first, with those reports. */
  async queue(query: { cursor?: string; limit?: number }): Promise<ModerationCommentPage> {
    const limit = Math.min(query.limit ?? MODERATION_DEFAULT_PAGE_SIZE, MODERATION_MAX_PAGE_SIZE);
    const groups = (await this.prisma.commentReport.groupBy(
      buildCommentQueueQuery({ cursor: query.cursor, limit }),
    )) as unknown as QueueGroup[];
    const page = groups.slice(0, limit);
    if (page.length === 0) return { items: [], nextCursor: null };

    const rows = (await this.prisma.patternComment.findMany({
      where: { id: { in: page.map((g) => g.commentId) } },
      include: {
        author: { select: { name: true } },
        pattern: {
          select: { name: true, shareToken: true, galleryListing: { select: { title: true } } },
        },
        reports: {
          where: { status: 'open' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: MODERATION_REPORTS_PER_ITEM,
        },
      },
    })) as ReportedCommentRow[];
    const byId = new Map(rows.map((row) => [row.id, row]));

    const items: ModerationCommentItem[] = [];
    for (const group of page) {
      const row = byId.get(group.commentId);
      // Deleted between the two queries: its reports went with it.
      if (!row) continue;
      items.push({
        commentId: row.id,
        body: row.body,
        authorName: row.author?.name ?? DELETED_USER_NAME,
        createdAt: row.createdAt.toISOString(),
        hiddenPendingReview: row.hiddenAt !== null,
        pattern: {
          token: row.pattern.shareToken,
          title: row.pattern.galleryListing?.title ?? row.pattern.name,
        },
        openReportCount: group._count._all,
        oldestOpenReportAt: row.reports[0]?.createdAt.toISOString() ?? '',
        reports: row.reports.map((r) => ({
          id: r.id,
          reason: r.reason as ReportReason,
          details: r.details,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    }

    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        groups.length > limit && last._min.createdAt
          ? encodeModerationCursor({ at: last._min.createdAt.toISOString(), id: last.commentId })
          : null,
    };
  }

  /**
   * Resolves every open report on a comment and records who did it and when.
   * `dismissed` shows the comment again; `removed` hides it for good (the
   * row stays, invisible, for the audit trail).
   */
  async resolve(
    moderatorId: string,
    commentId: string,
    dto: ResolveCommentReportsDto,
  ): Promise<ResolveCommentReportsResult> {
    const removing = dto.outcome === 'removed';
    return this.prisma.$transaction(
      async (tx: CommentModerationTx): Promise<ResolveCommentReportsResult> => {
        const comment = (await tx.patternComment.findUnique({
          where: { id: commentId },
          select: { id: true },
        })) as { id: string } | null;
        if (!comment) throw new NotFoundException('Comment not found');

        const now = new Date();
        const { count } = await tx.commentReport.updateMany({
          where: { commentId, status: 'open' },
          data: {
            status: removing ? 'actioned' : 'dismissed',
            resolvedAt: now,
            resolvedById: moderatorId,
            resolutionNote: dto.note?.trim() || null,
          },
        });
        if (count === 0) {
          throw new ConflictException('This comment has no open reports (already resolved?)');
        }
        await tx.patternComment.update({
          where: { id: commentId },
          data: removing ? { removedAt: now } : { hiddenAt: null },
        });
        return { resolved: count, comment: removing ? 'removed' : 'visible' };
      },
    );
  }
}
