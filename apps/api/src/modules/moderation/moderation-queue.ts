import { BadRequestException } from '@nestjs/common';

export const MODERATION_DEFAULT_PAGE_SIZE = 20;
export const MODERATION_MAX_PAGE_SIZE = 50;

/**
 * Keyset cursor for the review queue, which is ordered oldest open report
 * first (first come, first reviewed) with the pattern id as tie-breaker.
 * Opaque to clients (base64url JSON).
 */
export interface ModerationCursor {
  /** The oldest open report's createdAt (ISO) of the last pattern served. */
  at: string;
  id: string;
}

export function encodeModerationCursor(cursor: ModerationCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeModerationCursor(raw: string): ModerationCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  const c = parsed as Partial<ModerationCursor> | null;
  if (
    !c ||
    typeof c.at !== 'string' ||
    Number.isNaN(Date.parse(c.at)) ||
    typeof c.id !== 'string' ||
    c.id.length > 64
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  return { at: c.at, id: c.id };
}

/**
 * Prisma groupBy arguments for one queue page: patterns with at least one
 * open report, oldest open report first, starting after the cursor. Fetches
 * one extra group to know whether there is a next page.
 */
export function buildModerationQueueQuery(options: { cursor?: string; limit: number }) {
  let having: object | undefined;
  if (options.cursor) {
    const c = decodeModerationCursor(options.cursor);
    const at = new Date(c.at);
    having = {
      OR: [
        { createdAt: { _min: { gt: at } } },
        { AND: [{ createdAt: { _min: { equals: at } } }, { patternId: { gt: c.id } }] },
      ],
    };
  }
  return {
    by: ['patternId'] as ['patternId'],
    where: { status: 'open' as const },
    _count: { _all: true as const },
    _min: { createdAt: true as const },
    orderBy: [{ _min: { createdAt: 'asc' as const } }, { patternId: 'asc' as const }],
    ...(having ? { having } : {}),
    take: options.limit + 1,
  };
}

/**
 * The same queue for reported comments: comments with at least one open
 * report, oldest open report first, comment id as tie-breaker.
 */
export function buildCommentQueueQuery(options: { cursor?: string; limit: number }) {
  let having: object | undefined;
  if (options.cursor) {
    const c = decodeModerationCursor(options.cursor);
    const at = new Date(c.at);
    having = {
      OR: [
        { createdAt: { _min: { gt: at } } },
        { AND: [{ createdAt: { _min: { equals: at } } }, { commentId: { gt: c.id } }] },
      ],
    };
  }
  return {
    by: ['commentId'] as ['commentId'],
    where: { status: 'open' as const },
    _count: { _all: true as const },
    _min: { createdAt: true as const },
    orderBy: [{ _min: { createdAt: 'asc' as const } }, { commentId: 'asc' as const }],
    ...(having ? { having } : {}),
    take: options.limit + 1,
  };
}
