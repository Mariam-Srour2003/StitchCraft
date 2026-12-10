import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  GalleryLicence,
  GalleryPage,
  GallerySort,
  Pattern,
  PatternCredit,
  PatternType,
  PublicPattern,
  ShareStatus,
} from '@hobbygrid/types';
import { REPORT_HIDE_THRESHOLD, sharedPatternAllowsCopy } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toPatternDto } from '../patterns/patterns.mapper';
import type { CopySharedPatternDto } from './dto/copy-shared-pattern.dto';
import type { PublishToGalleryDto } from './dto/publish-to-gallery.dto';
import type { ReportPatternDto } from './dto/report-pattern.dto';
import {
  buildGalleryQuery,
  cursorAfter,
  GALLERY_DEFAULT_PAGE_SIZE,
  GALLERY_MAX_PAGE_SIZE,
} from './gallery-query';
import type { GalleryListingRow, SharedPatternRow } from './public-pattern.mapper';
import { toGalleryCard, toPublicMeta, toPublicPattern } from './public-pattern.mapper';
import { generateShareToken, isWellFormedShareToken } from './share-token';

/** Tries at a fresh token if one collides with the unique index (astronomically unlikely). */
const TOKEN_ATTEMPTS = 3;

type ListingRow = GalleryListingRow & { id: string };
type OwnedPatternRow = SharedPatternRow & {
  id: string;
  sharedAt: Date | null;
  galleryRemovedAt?: Date | null;
  project: { userId: string };
  galleryListing: ListingRow | null;
};

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}

@Injectable()
export class SharingService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Owner: link sharing -------------------------------------------------

  async status(userId: string, patternId: string): Promise<ShareStatus> {
    return this.toStatus(await this.getOwned(userId, patternId));
  }

  /** Turns link sharing on; keeps the existing token when already shared. */
  async enableLink(userId: string, patternId: string): Promise<ShareStatus> {
    const pattern = await this.getOwned(userId, patternId);
    if (pattern.shareToken) return this.toStatus(pattern);
    return this.toStatus(await this.assignNewToken(pattern));
  }

  /** Replaces the token: every old link stops working at once. */
  async regenerateLink(userId: string, patternId: string): Promise<ShareStatus> {
    const pattern = await this.getOwned(userId, patternId);
    return this.toStatus(await this.assignNewToken(pattern));
  }

  /**
   * Stops sharing: the token is cleared (old links 404) and, since gallery
   * cards link through the token, the pattern also leaves the gallery.
   */
  async revokeLink(userId: string, patternId: string): Promise<ShareStatus> {
    const pattern = await this.getOwned(userId, patternId);
    await this.prisma.$transaction([
      this.prisma.galleryListing.deleteMany({ where: { patternId } }),
      this.prisma.pattern.update({
        where: { id: patternId },
        data: { shareToken: null, sharedAt: null },
      }),
    ]);
    return this.toStatus({ ...pattern, shareToken: null, sharedAt: null, galleryListing: null });
  }

  // ---- Owner: gallery ------------------------------------------------------

  async publish(userId: string, patternId: string, dto: PublishToGalleryDto): Promise<ShareStatus> {
    if (dto.rightsConfirmed !== true) {
      throw new BadRequestException(
        'Confirm that you own the rights to this image before publishing it',
      );
    }
    let pattern = await this.getOwned(userId, patternId);
    if (pattern.galleryRemovedAt) {
      throw new ForbiddenException(
        'A moderator removed this pattern from the gallery, so it cannot be published again',
      );
    }
    if (!pattern.shareToken) pattern = await this.assignNewToken(pattern);

    // Re-publishing does not clear a hide: if enough reports are still open,
    // the listing stays out of the gallery until a moderator resolves them.
    const openReports = await this.prisma.patternReport.count({
      where: { patternId, status: 'open' },
    });
    const hiddenAt =
      openReports >= REPORT_HIDE_THRESHOLD
        ? (pattern.galleryListing?.hiddenAt ?? new Date())
        : null;

    const fields = {
      title: dto.title.trim(),
      description: dto.description?.trim() || null,
      craftType: dto.craftType,
      licence: dto.licence,
      creditName: dto.creditName?.trim() || null,
      rightsConfirmedAt: new Date(),
      hiddenAt,
    };
    const listing = (await this.prisma.galleryListing.upsert({
      where: { patternId },
      create: { patternId, ...fields },
      update: fields,
    })) as ListingRow;
    return this.toStatus({ ...pattern, galleryListing: listing });
  }

  async unpublish(userId: string, patternId: string): Promise<ShareStatus> {
    const pattern = await this.getOwned(userId, patternId);
    await this.prisma.galleryListing.deleteMany({ where: { patternId } });
    return this.toStatus({ ...pattern, galleryListing: null });
  }

  /**
   * Turns comments on or off. Off keeps existing comments but shows none and
   * takes no new ones; turning it back on shows them again.
   */
  async setCommentsEnabled(
    userId: string,
    patternId: string,
    enabled: boolean,
  ): Promise<ShareStatus> {
    const pattern = await this.getOwned(userId, patternId);
    await this.prisma.pattern.update({
      where: { id: patternId },
      data: { commentsEnabled: enabled },
    });
    return this.toStatus({ ...pattern, commentsEnabled: enabled });
  }

  // ---- Public --------------------------------------------------------------

  async getPublic(token: string): Promise<PublicPattern> {
    const pattern = await this.findShared(token);
    return toPublicPattern(pattern, pattern.galleryListing);
  }

  /**
   * Copies a shared pattern's chart (grid, palette, sizing, backstitches)
   * into the caller's own patterns, crediting the source. View-only
   * listings refuse.
   */
  async copy(userId: string, token: string, dto: CopySharedPatternDto): Promise<Pattern> {
    const source = await this.findShared(token);
    const publicView = toPublicPattern(source, source.galleryListing);
    if (!sharedPatternAllowsCopy(publicView.licence)) {
      throw new ForbiddenException('This pattern is view only: its author reserves all rights');
    }

    let projectId = dto.projectId;
    if (projectId) {
      const project = await this.prisma.project.findUnique({ where: { id: projectId } });
      if (!project) throw new NotFoundException('Project not found');
      if (project.userId !== userId) {
        throw new ForbiddenException('You do not have access to this project');
      }
    } else {
      const project = await this.prisma.project.create({
        data: { userId, name: publicView.title },
      });
      projectId = project.id as string;
    }

    const credit: PatternCredit = {
      title: publicView.title,
      creditName: publicView.creditName,
      licence: publicView.licence,
      sourcePath: `/p/${token}`,
    };
    const create = this.prisma.pattern.create({
      data: {
        projectId,
        name: publicView.title,
        type: source.type as PatternType,
        width: source.width,
        height: source.height,
        palette: source.palette as object[],
        grid: source.grid as object[],
        meta: { createdFrom: 'copy', ...toPublicMeta(source.meta), copiedFrom: credit } as object,
        copiedFromPatternId: source.id,
      },
    });
    // Owners copying their own pattern don't inflate "most copied".
    const isOwner = source.project.userId === userId;
    const [copy] = isOwner
      ? [await create]
      : await this.prisma.$transaction([
          create,
          this.prisma.pattern.update({
            where: { id: source.id },
            data: { copyCount: { increment: 1 } },
          }),
        ]);
    return toPatternDto(copy);
  }

  /**
   * Records a report for moderation. One report per user per pattern; once
   * REPORT_HIDE_THRESHOLD open reports exist, the gallery listing is hidden
   * automatically until a moderator reviews it. The share link keeps working.
   */
  async report(
    userId: string,
    token: string,
    dto: ReportPatternDto,
  ): Promise<{ received: true; hiddenFromGallery: boolean }> {
    const pattern = await this.findShared(token);
    if (pattern.project.userId === userId) {
      throw new BadRequestException('You cannot report your own pattern');
    }
    try {
      await this.prisma.patternReport.create({
        data: {
          patternId: pattern.id,
          reporterId: userId,
          reason: dto.reason,
          details: dto.details?.trim() || null,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('You have already reported this pattern');
      }
      throw error;
    }

    const openReports = await this.prisma.patternReport.count({
      where: { patternId: pattern.id, status: 'open' },
    });
    let hiddenFromGallery = pattern.galleryListing?.hiddenAt != null;
    if (openReports >= REPORT_HIDE_THRESHOLD) {
      await this.prisma.galleryListing.updateMany({
        where: { patternId: pattern.id, hiddenAt: null },
        data: { hiddenAt: new Date() },
      });
      hiddenFromGallery = pattern.galleryListing !== null;
    }
    return { received: true, hiddenFromGallery };
  }

  // ---- Gallery -------------------------------------------------------------

  async gallery(query: {
    craft?: PatternType;
    sort?: GallerySort;
    cursor?: string;
    limit?: number;
  }): Promise<GalleryPage> {
    const sort = query.sort ?? 'newest';
    const limit = Math.min(query.limit ?? GALLERY_DEFAULT_PAGE_SIZE, GALLERY_MAX_PAGE_SIZE);
    const rows = (await this.prisma.galleryListing.findMany({
      ...buildGalleryQuery({ craft: query.craft, sort, cursor: query.cursor, limit }),
      include: {
        pattern: {
          select: {
            name: true,
            type: true,
            width: true,
            height: true,
            palette: true,
            grid: true,
            meta: true,
            shareToken: true,
            copyCount: true,
            likeCount: true,
            commentsEnabled: true,
          },
        },
      },
    })) as (ListingRow & { pattern: SharedPatternRow })[];

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toGalleryCard),
      nextCursor: rows.length > limit && last ? cursorAfter(sort, last) : null,
    };
  }

  // ---- Helpers -------------------------------------------------------------

  private async findShared(token: string): Promise<OwnedPatternRow> {
    // Malformed tokens 404 without a query, same as unknown ones.
    if (!isWellFormedShareToken(token)) throw new NotFoundException('Shared pattern not found');
    const pattern = (await this.prisma.pattern.findUnique({
      where: { shareToken: token },
      include: { project: { select: { userId: true } }, galleryListing: true },
    })) as OwnedPatternRow | null;
    if (!pattern) throw new NotFoundException('Shared pattern not found');
    return pattern;
  }

  private async getOwned(userId: string, patternId: string): Promise<OwnedPatternRow> {
    const pattern = (await this.prisma.pattern.findUnique({
      where: { id: patternId },
      include: { project: { select: { userId: true } }, galleryListing: true },
    })) as OwnedPatternRow | null;
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId) {
      throw new ForbiddenException('You do not have access to this pattern');
    }
    return pattern;
  }

  private async assignNewToken(pattern: OwnedPatternRow): Promise<OwnedPatternRow> {
    for (let attempt = 1; ; attempt++) {
      const shareToken = generateShareToken();
      try {
        const updated = (await this.prisma.pattern.update({
          where: { id: pattern.id },
          data: { shareToken, sharedAt: new Date() },
        })) as { shareToken: string; sharedAt: Date };
        return { ...pattern, shareToken: updated.shareToken, sharedAt: updated.sharedAt };
      } catch (error) {
        if (!isUniqueViolation(error) || attempt >= TOKEN_ATTEMPTS) throw error;
      }
    }
  }

  private toStatus(pattern: OwnedPatternRow): ShareStatus {
    const listing = pattern.galleryListing;
    return {
      token: pattern.shareToken,
      sharedAt: pattern.sharedAt ? pattern.sharedAt.toISOString() : null,
      commentsEnabled: pattern.commentsEnabled,
      likeCount: pattern.likeCount,
      listing: listing
        ? {
            title: listing.title,
            description: listing.description,
            craftType: listing.craftType as PatternType,
            licence: listing.licence as GalleryLicence,
            creditName: listing.creditName,
            publishedAt: listing.publishedAt.toISOString(),
            hiddenPendingReview: listing.hiddenAt !== null,
          }
        : null,
    };
  }
}
