import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  CommentPage,
  LikeState,
  PatternLikerPage,
  PublicComment,
  ReportCommentResult,
  UserRole,
} from '@hobbygrid/types';
import {
  canModerate,
  COMMENT_EDIT_WINDOW_MS,
  COMMENT_MAX_LENGTH,
  COMMENT_REPORT_HIDE_THRESHOLD,
  DELETED_USER_NAME,
  normalizeCommentBody,
  PATTERN_AUTHOR_NAME,
  withinCommentEditWindow,
} from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { isWellFormedShareToken } from '../sharing/share-token';
import {
  COMMENTS_DEFAULT_PAGE_SIZE,
  COMMENTS_MAX_PAGE_SIZE,
  decodeNewestFirstCursor,
  decodeOffsetCursor,
  encodeNewestFirstCursor,
  encodeOffsetCursor,
} from './comment-cursor';
import { CommunityRateLimits } from './community-rate-limits';
import type { ReportCommentDto } from './dto/report-comment.dto';

/** The columns of a shared pattern that decide who may like or comment. */
interface EngagementPatternRow {
  id: string;
  likeCount: number;
  commentsEnabled: boolean;
  project: { userId: string };
  galleryListing: { creditName: string | null; hiddenAt: Date | null } | null;
}

export interface CommentRow {
  id: string;
  patternId: string;
  authorId: string | null;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  hiddenAt: Date | null;
  removedAt: Date | null;
  author: { name: string } | null;
}

type CommentWithPatternRow = CommentRow & { pattern: EngagementPatternRow };

/** Who is looking at a pattern's comments, and how that pattern is credited. */
export interface CommentViewer {
  userId: string | null;
  isModerator: boolean;
  ownerId: string;
  creditName: string | null;
}

const ENGAGEMENT_SELECT = {
  id: true,
  likeCount: true,
  commentsEnabled: true,
  project: { select: { userId: true } },
  galleryListing: { select: { creditName: true, hiddenAt: true } },
} as const;

const AUTHOR_INCLUDE = { author: { select: { name: true } } } as const;

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}

/**
 * Builds the public view of a comment field by field: never the author's id
 * or email. The pattern's own author is shown under the listing's credit
 * name (their account name stays private, as on the listing itself).
 */
export function toPublicComment(
  row: CommentRow,
  viewer: CommentViewer,
  now: number,
): PublicComment {
  const byPatternAuthor = row.authorId !== null && row.authorId === viewer.ownerId;
  const mine = viewer.userId !== null && row.authorId === viewer.userId;
  let authorName: string;
  if (row.authorId === null || !row.author) authorName = DELETED_USER_NAME;
  else if (byPatternAuthor) authorName = viewer.creditName ?? PATTERN_AUTHOR_NAME;
  else authorName = row.author.name;
  return {
    id: row.id,
    body: row.body,
    authorName,
    byPatternAuthor,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    mine,
    editableUntil:
      mine && withinCommentEditWindow(row.createdAt, now)
        ? new Date(row.createdAt.getTime() + COMMENT_EDIT_WINDOW_MS).toISOString()
        : null,
    canDelete:
      viewer.userId !== null && (mine || viewer.userId === viewer.ownerId || viewer.isModerator),
    canReport: viewer.userId !== null && !mine,
  };
}

/** Likes and comments on patterns published to the gallery. */
@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: CommunityRateLimits,
  ) {}

  // ---- Likes -----------------------------------------------------------------

  async likeState(userId: string, token: string): Promise<LikeState> {
    const pattern = await this.findShared(token);
    const like = await this.prisma.patternLike.findUnique({
      where: { patternId_userId: { patternId: pattern.id, userId } },
    });
    return {
      liked: like !== null,
      likeCount: pattern.likeCount,
      canLike: this.openToEngagement(pattern) && pattern.project.userId !== userId,
    };
  }

  /**
   * Likes or unlikes. Idempotent: liking twice keeps one like (the primary
   * key on pattern + user, written with ON CONFLICT DO NOTHING), unliking
   * something not liked does nothing. The count comes from patterns.likeCount,
   * which a database trigger keeps in step with the likes table.
   */
  async setLike(userId: string, token: string, liked: boolean): Promise<LikeState> {
    const pattern = await this.findShared(token);
    if (liked) {
      this.assertOpen(pattern, 'liked');
      if (pattern.project.userId === userId) {
        throw new ForbiddenException('You cannot like your own pattern');
      }
    }
    this.limits.likeToggle(userId, pattern.id);

    if (liked) {
      await this.prisma.patternLike.createMany({
        data: [{ patternId: pattern.id, userId }],
        skipDuplicates: true,
      });
    } else {
      await this.prisma.patternLike.deleteMany({ where: { patternId: pattern.id, userId } });
    }
    const fresh = (await this.prisma.pattern.findUnique({
      where: { id: pattern.id },
      select: { likeCount: true },
    })) as { likeCount: number } | null;
    return {
      liked,
      likeCount: fresh?.likeCount ?? 0,
      canLike: this.openToEngagement(pattern) && pattern.project.userId !== userId,
    };
  }

  /** For the owner: who liked their pattern, newest first, display names only. */
  async likers(
    userId: string,
    patternId: string,
    query: { cursor?: string; limit?: number },
  ): Promise<PatternLikerPage> {
    const pattern = (await this.prisma.pattern.findUnique({
      where: { id: patternId },
      select: { likeCount: true, project: { select: { userId: true } } },
    })) as { likeCount: number; project: { userId: string } } | null;
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId) {
      throw new ForbiddenException('You do not have access to this pattern');
    }

    // Offset paging: a keyset cursor would need the liker's user id as its
    // tie-breaker, and the owner gets display names only.
    const limit = Math.min(query.limit ?? COMMENTS_DEFAULT_PAGE_SIZE, COMMENTS_MAX_PAGE_SIZE);
    const offset = query.cursor ? decodeOffsetCursor(query.cursor) : 0;
    const rows = (await this.prisma.patternLike.findMany({
      where: { patternId },
      orderBy: [{ createdAt: 'desc' }, { userId: 'desc' }],
      skip: offset,
      take: limit + 1,
      select: { createdAt: true, user: { select: { name: true } } },
    })) as { createdAt: Date; user: { name: string } }[];
    return {
      items: rows
        .slice(0, limit)
        .map((row) => ({ name: row.user.name, likedAt: row.createdAt.toISOString() })),
      nextCursor: rows.length > limit ? encodeOffsetCursor(offset + limit) : null,
      likeCount: pattern.likeCount,
    };
  }

  // ---- Comments --------------------------------------------------------------

  /** Visible comments, newest first. Empty when the pattern is not open to comments. */
  async listComments(
    viewerId: string | null,
    token: string,
    query: { cursor?: string; limit?: number },
  ): Promise<CommentPage> {
    const pattern = await this.findShared(token);
    if (!pattern.galleryListing || !pattern.commentsEnabled) {
      return { items: [], nextCursor: null, commentsEnabled: false, canComment: false };
    }

    const limit = Math.min(query.limit ?? COMMENTS_DEFAULT_PAGE_SIZE, COMMENTS_MAX_PAGE_SIZE);
    const and: object[] = [{ patternId: pattern.id }, { hiddenAt: null }, { removedAt: null }];
    if (query.cursor) {
      const c = decodeNewestFirstCursor(query.cursor);
      const at = new Date(c.at);
      and.push({ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: c.id } }] });
    }
    const rows = (await this.prisma.patternComment.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: AUTHOR_INCLUDE,
    })) as CommentRow[];

    const viewer = await this.viewer(viewerId, pattern);
    const now = Date.now();
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => toPublicComment(row, viewer, now)),
      nextCursor:
        rows.length > limit && last
          ? encodeNewestFirstCursor({ at: last.createdAt.toISOString(), id: last.id })
          : null,
      commentsEnabled: true,
      canComment: viewerId !== null && this.openToEngagement(pattern),
    };
  }

  async createComment(userId: string, token: string, rawBody: string): Promise<PublicComment> {
    const pattern = await this.findShared(token);
    this.assertOpen(pattern, 'commented on');
    if (!pattern.commentsEnabled) {
      throw new ForbiddenException('The author has turned comments off for this pattern');
    }
    const body = this.normalize(rawBody);
    this.limits.comment(userId);

    const row = (await this.prisma.patternComment.create({
      data: { patternId: pattern.id, authorId: userId, body },
      include: AUTHOR_INCLUDE,
    })) as CommentRow;
    return toPublicComment(row, await this.viewer(userId, pattern), Date.now());
  }

  /** Authors may edit their own comment for COMMENT_EDIT_WINDOW_MS after posting it. */
  async updateComment(userId: string, commentId: string, rawBody: string): Promise<PublicComment> {
    const comment = await this.findComment(commentId);
    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }
    if (!withinCommentEditWindow(comment.createdAt, Date.now())) {
      throw new ForbiddenException(
        `Comments can only be edited for ${COMMENT_EDIT_WINDOW_MS / 60_000} minutes after posting`,
      );
    }
    if (comment.hiddenAt) {
      throw new ForbiddenException('This comment is hidden pending review and cannot be edited');
    }
    if (!comment.pattern.commentsEnabled || !comment.pattern.galleryListing) {
      throw new ForbiddenException('Comments are closed on this pattern');
    }
    const body = this.normalize(rawBody);
    this.limits.comment(userId);

    const row = (await this.prisma.patternComment.update({
      where: { id: commentId },
      data: { body, editedAt: new Date(Date.now()) },
      include: AUTHOR_INCLUDE,
    })) as CommentRow;
    return toPublicComment(row, await this.viewer(userId, comment.pattern), Date.now());
  }

  /**
   * Deletes a comment. Its author and the pattern's owner delete it outright
   * (with any reports on it). A moderator deleting someone else's comment
   * removes it the way the review queue does: the row is kept, invisible,
   * and its open reports are closed as actioned, for the audit trail.
   */
  async deleteComment(userId: string, commentId: string): Promise<void> {
    const comment = await this.findComment(commentId);
    if (comment.authorId === userId || comment.pattern.project.userId === userId) {
      await this.prisma.patternComment.delete({ where: { id: commentId } });
      return;
    }
    if (!canModerate(await this.roleOf(userId))) {
      throw new ForbiddenException('You cannot delete this comment');
    }
    const now = new Date(Date.now());
    await this.prisma.$transaction([
      this.prisma.patternComment.update({ where: { id: commentId }, data: { removedAt: now } }),
      this.prisma.commentReport.updateMany({
        where: { commentId, status: 'open' },
        data: { status: 'actioned', resolvedAt: now, resolvedById: userId },
      }),
    ]);
  }

  /**
   * Records a report on a comment (one per user per comment). At
   * COMMENT_REPORT_HIDE_THRESHOLD open reports the comment is hidden from
   * everyone until a moderator reviews it.
   */
  async reportComment(
    userId: string,
    commentId: string,
    dto: ReportCommentDto,
  ): Promise<ReportCommentResult> {
    const comment = await this.findComment(commentId);
    if (comment.authorId === userId) {
      throw new BadRequestException('You cannot report your own comment');
    }
    try {
      await this.prisma.commentReport.create({
        data: {
          commentId,
          reporterId: userId,
          reason: dto.reason,
          details: dto.details?.trim() || null,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('You have already reported this comment');
      }
      throw error;
    }

    const openReports = await this.prisma.commentReport.count({
      where: { commentId, status: 'open' },
    });
    if (openReports >= COMMENT_REPORT_HIDE_THRESHOLD) {
      await this.prisma.patternComment.updateMany({
        where: { id: commentId, hiddenAt: null },
        data: { hiddenAt: new Date(Date.now()) },
      });
      return { received: true, hiddenPendingReview: true };
    }
    return { received: true, hiddenPendingReview: comment.hiddenAt !== null };
  }

  // ---- Helpers ---------------------------------------------------------------

  /** In the gallery and not hidden pending review. */
  private openToEngagement(pattern: EngagementPatternRow): boolean {
    return pattern.galleryListing !== null && pattern.galleryListing.hiddenAt === null;
  }

  private assertOpen(pattern: EngagementPatternRow, verb: string): void {
    if (!pattern.galleryListing) {
      throw new ForbiddenException(`Only patterns in the gallery can be ${verb}`);
    }
    if (pattern.galleryListing.hiddenAt) {
      throw new ForbiddenException(`This pattern is under review and cannot be ${verb} right now`);
    }
  }

  private normalize(raw: string): string {
    const body = normalizeCommentBody(typeof raw === 'string' ? raw : '');
    if (body === null) {
      throw new BadRequestException(
        `A comment must be between 1 and ${COMMENT_MAX_LENGTH} characters`,
      );
    }
    return body;
  }

  private async findShared(token: string): Promise<EngagementPatternRow> {
    if (!isWellFormedShareToken(token)) throw new NotFoundException('Shared pattern not found');
    const pattern = (await this.prisma.pattern.findUnique({
      where: { shareToken: token },
      select: ENGAGEMENT_SELECT,
    })) as EngagementPatternRow | null;
    if (!pattern) throw new NotFoundException('Shared pattern not found');
    return pattern;
  }

  /** A comment that has not been removed by a moderator, with its pattern. */
  private async findComment(commentId: string): Promise<CommentWithPatternRow> {
    const comment = (await this.prisma.patternComment.findUnique({
      where: { id: commentId },
      include: { ...AUTHOR_INCLUDE, pattern: { select: ENGAGEMENT_SELECT } },
    })) as CommentWithPatternRow | null;
    if (!comment || comment.removedAt) throw new NotFoundException('Comment not found');
    return comment;
  }

  private async viewer(
    userId: string | null,
    pattern: EngagementPatternRow,
  ): Promise<CommentViewer> {
    return {
      userId,
      // Only looked up when it could matter: owners can already delete everything.
      isModerator:
        userId !== null && userId !== pattern.project.userId
          ? canModerate(await this.roleOf(userId))
          : false,
      ownerId: pattern.project.userId,
      creditName: pattern.galleryListing?.creditName ?? null,
    };
  }

  private async roleOf(userId: string): Promise<UserRole | null> {
    const user = (await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })) as { role: UserRole } | null;
    return user?.role ?? null;
  }
}
