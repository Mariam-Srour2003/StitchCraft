import type {
  EncodedRow,
  GalleryCard,
  GalleryLicence,
  PaletteEntry,
  PatternMeta,
  PatternType,
  PublicPattern,
  PublicPatternMeta,
} from '@hobbygrid/types';
import { DRILL_SHAPES, MOSAIC_MATERIAL_VALUES, sharedPatternAllowsCopy } from '@hobbygrid/types';

import { buildPatternPreview } from './pattern-preview';

/** The stored columns the public views read (a subset of the Prisma rows). */
export interface SharedPatternRow {
  name: string;
  type: PatternType | string;
  width: number;
  height: number;
  palette: unknown;
  grid: unknown;
  meta: unknown;
  shareToken: string | null;
  copyCount: number;
  likeCount: number;
  commentsEnabled: boolean;
}

export interface GalleryListingRow {
  title: string;
  description: string | null;
  craftType: PatternType | string;
  licence: GalleryLicence | string;
  creditName: string | null;
  publishedAt: Date;
  hiddenAt: Date | null;
}

/**
 * Meta fields that are part of the chart itself. Everything else in
 * PatternMeta (stitching progress, conversion job ids, cleanup stats, copy
 * provenance) is the owner's private working state and stays out.
 */
export function toPublicMeta(meta: unknown): PublicPatternMeta {
  const m = (meta ?? {}) as Partial<PatternMeta>;
  const out: PublicPatternMeta = {};
  if (typeof m.fabricCount === 'number') out.fabricCount = m.fabricCount;
  if (typeof m.drillSizeMm === 'number') out.drillSizeMm = m.drillSizeMm;
  if (m.drillShape && DRILL_SHAPES.includes(m.drillShape)) out.drillShape = m.drillShape;
  if (typeof m.beadCatalogueId === 'string') out.beadCatalogueId = m.beadCatalogueId;
  if (typeof m.boardPegs === 'number') out.boardPegs = m.boardPegs;
  if (Array.isArray(m.backstitches)) out.backstitches = m.backstitches;
  if (Array.isArray(m.partialStitches)) out.partialStitches = m.partialStitches;
  if (typeof m.mosaicMaterial === 'string' && MOSAIC_MATERIAL_VALUES.includes(m.mosaicMaterial)) {
    out.mosaicMaterial = m.mosaicMaterial;
  }
  if (typeof m.tileSizeMm === 'number') out.tileSizeMm = m.tileSizeMm;
  return out;
}

/**
 * What `/p/:token` returns. Every field is picked explicitly: no ids, owner,
 * email, project or private meta. A listing hidden after reports still shows
 * its title/licence here (the link keeps working); it is only left out of
 * the gallery.
 */
export function toPublicPattern(
  pattern: SharedPatternRow,
  listing: GalleryListingRow | null,
): PublicPattern {
  const licence = (listing?.licence ?? null) as GalleryLicence | null;
  return {
    token: pattern.shareToken ?? '',
    title: listing?.title ?? pattern.name,
    description: listing?.description ?? null,
    type: (listing?.craftType ?? pattern.type) as PatternType,
    width: pattern.width,
    height: pattern.height,
    palette: pattern.palette as PaletteEntry[],
    grid: pattern.grid as EncodedRow[],
    meta: toPublicMeta(pattern.meta),
    licence,
    creditName: listing?.creditName ?? null,
    canCopy: sharedPatternAllowsCopy(licence),
    copyCount: pattern.copyCount,
    likeCount: pattern.likeCount,
    // Likes and comments live on gallery listings; a link-only share has neither.
    commentsEnabled: listing !== null && pattern.commentsEnabled,
    publishedAt: listing ? listing.publishedAt.toISOString() : null,
  };
}

export function toGalleryCard(
  listing: GalleryListingRow & { pattern: SharedPatternRow },
): GalleryCard {
  const p = listing.pattern;
  return {
    token: p.shareToken ?? '',
    title: listing.title,
    type: listing.craftType as PatternType,
    width: p.width,
    height: p.height,
    licence: listing.licence as GalleryLicence,
    creditName: listing.creditName,
    copyCount: p.copyCount,
    likeCount: p.likeCount,
    publishedAt: listing.publishedAt.toISOString(),
    preview: buildPatternPreview(
      p.grid as EncodedRow[],
      p.width,
      p.height,
      p.palette as PaletteEntry[],
    ),
  };
}
