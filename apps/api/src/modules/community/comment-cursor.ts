import { BadRequestException } from '@nestjs/common';

export const COMMENTS_DEFAULT_PAGE_SIZE = 20;
export const COMMENTS_MAX_PAGE_SIZE = 50;

/**
 * Keyset cursor for newest-first lists (comments, likers): the createdAt of
 * the last row served plus its id as tie-breaker. Opaque to clients.
 */
export interface NewestFirstCursor {
  at: string;
  id: string;
}

export function encodeNewestFirstCursor(cursor: NewestFirstCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeNewestFirstCursor(raw: string): NewestFirstCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  const c = parsed as Partial<NewestFirstCursor> | null;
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

/** Cursor for short owner-only lists paged by offset. */
export function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset })).toString('base64url');
}

export function decodeOffsetCursor(raw: string): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  const o = (parsed as { o?: unknown } | null)?.o;
  if (typeof o !== 'number' || !Number.isInteger(o) || o < 0 || o > 1_000_000) {
    throw new BadRequestException('Invalid cursor');
  }
  return o;
}
