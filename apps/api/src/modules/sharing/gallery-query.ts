import { BadRequestException } from '@nestjs/common';

import type { GallerySort, PatternType } from '@hobbygrid/types';

export const GALLERY_DEFAULT_PAGE_SIZE = 24;
export const GALLERY_MAX_PAGE_SIZE = 48;

/**
 * Keyset cursor: the sort key of the last card served plus its id as a
 * tie-breaker. Opaque to clients (base64url JSON).
 */
interface GalleryCursor {
  s: GallerySort;
  /** publishedAt (ISO) for `newest`, copyCount / likeCount for `most_copied` / `most_liked`. */
  v: string | number;
  id: string;
}

export function encodeGalleryCursor(cursor: GalleryCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeGalleryCursor(raw: string, sort: GallerySort): GalleryCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  const c = parsed as Partial<GalleryCursor> | null;
  const valueOk =
    sort === 'newest'
      ? typeof c?.v === 'string' && !Number.isNaN(Date.parse(c.v))
      : typeof c?.v === 'number' && Number.isInteger(c.v) && c.v >= 0;
  if (!c || c.s !== sort || !valueOk || typeof c.id !== 'string' || c.id.length > 64) {
    throw new BadRequestException('Invalid cursor');
  }
  return c as GalleryCursor;
}

export interface GalleryQueryOptions {
  craft?: PatternType;
  sort: GallerySort;
  cursor?: string;
  limit: number;
}

/** The pattern counter a count-based sort orders by. */
const COUNT_FIELD = { most_copied: 'copyCount', most_liked: 'likeCount' } as const;

/**
 * Prisma findMany arguments for one gallery page: visible listings only
 * (not hidden after reports, still shared by link), optionally one craft,
 * newest, most copied or most liked first, starting after the cursor.
 * Fetches one extra row to know whether there is a next page.
 */
export function buildGalleryQuery(options: GalleryQueryOptions) {
  const and: object[] = [{ hiddenAt: null }, { pattern: { shareToken: { not: null } } }];
  if (options.craft) and.push({ craftType: options.craft });

  if (options.cursor) {
    const c = decodeGalleryCursor(options.cursor, options.sort);
    if (options.sort === 'newest') {
      const at = new Date(c.v as string);
      and.push({ OR: [{ publishedAt: { lt: at } }, { publishedAt: at, id: { lt: c.id } }] });
    } else {
      const n = c.v as number;
      const field = COUNT_FIELD[options.sort];
      and.push({
        OR: [{ pattern: { [field]: { lt: n } } }, { pattern: { [field]: n }, id: { lt: c.id } }],
      });
    }
  }

  const orderBy =
    options.sort === 'newest'
      ? [{ publishedAt: 'desc' as const }, { id: 'desc' as const }]
      : options.sort === 'most_copied'
        ? [{ pattern: { copyCount: 'desc' as const } }, { id: 'desc' as const }]
        : [{ pattern: { likeCount: 'desc' as const } }, { id: 'desc' as const }];

  return {
    where: { AND: and },
    orderBy,
    take: options.limit + 1,
  };
}

/** The cursor that continues after `last` under `sort`. */
export function cursorAfter(
  sort: GallerySort,
  last: { id: string; publishedAt: Date; pattern: { copyCount: number; likeCount: number } },
): string {
  return encodeGalleryCursor({
    s: sort,
    v: sort === 'newest' ? last.publishedAt.toISOString() : last.pattern[COUNT_FIELD[sort]],
    id: last.id,
  });
}
