import type { Backstitch } from '../models/backstitch';
import type { EncodedRow } from '../models/grid';
import type { PaletteEntry } from '../models/palette.model';
import type { PartialStitch } from '../models/partial-stitch';
import type { DrillShape, MosaicMaterial, PatternType } from '../models/pattern.model';

/** Licences a pattern can be published to the gallery under. */
export type GalleryLicence = 'cc_by_4' | 'cc_by_nc_4' | 'cc0' | 'all_rights_reserved';

export const GALLERY_LICENCE_VALUES: readonly GalleryLicence[] = [
  'cc_by_4',
  'cc_by_nc_4',
  'cc0',
  'all_rights_reserved',
];

export interface GalleryLicenceInfo {
  label: string;
  /** Others may copy the grid into their own patterns. */
  allowsCopy: boolean;
  url: string | null;
}

export const GALLERY_LICENCES: Readonly<Record<GalleryLicence, GalleryLicenceInfo>> = {
  cc_by_4: {
    label: 'CC BY 4.0',
    allowsCopy: true,
    url: 'https://creativecommons.org/licenses/by/4.0/',
  },
  cc_by_nc_4: {
    label: 'CC BY-NC 4.0',
    allowsCopy: true,
    url: 'https://creativecommons.org/licenses/by-nc/4.0/',
  },
  cc0: {
    label: 'CC0 (public domain)',
    allowsCopy: true,
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  all_rights_reserved: {
    label: 'All rights reserved — view only',
    allowsCopy: false,
    url: null,
  },
};

/**
 * Whether a shared pattern may be copied: a link-only share (no gallery
 * licence) can be copied by anyone the owner gave the link to; a gallery
 * listing follows its licence.
 */
export function sharedPatternAllowsCopy(licence: GalleryLicence | null): boolean {
  return licence === null || GALLERY_LICENCES[licence].allowsCopy;
}

export type ReportReason = 'copyright' | 'inappropriate' | 'spam' | 'other';

export const REPORT_REASON_VALUES: readonly ReportReason[] = [
  'copyright',
  'inappropriate',
  'spam',
  'other',
];

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  copyright: 'It copies someone else’s work',
  inappropriate: 'Inappropriate or offensive',
  spam: 'Spam or advertising',
  other: 'Something else',
};

/** Open reports from different users after which a listing leaves the gallery pending review. */
export const REPORT_HIDE_THRESHOLD = 3;

/** The owner's view of how a pattern is shared. */
export interface ShareStatus {
  /** Link token while shared; null when not shared. The public page is `/p/<token>`. */
  token: string | null;
  sharedAt: string | null;
  listing: GalleryListingOwnerView | null;
  /** Whether signed-in visitors may comment while the pattern is in the gallery. */
  commentsEnabled: boolean;
  likeCount: number;
}

export interface GalleryListingOwnerView {
  title: string;
  description: string | null;
  craftType: PatternType;
  licence: GalleryLicence;
  creditName: string | null;
  publishedAt: string;
  /** True while hidden from the gallery after reports, pending review. */
  hiddenPendingReview: boolean;
}

export interface PublishToGalleryDto {
  title: string;
  description?: string;
  craftType: PatternType;
  licence: GalleryLicence;
  creditName?: string;
  /** Must be true: the owner confirms they own the rights to the image. */
  rightsConfirmed: boolean;
}

/**
 * What anyone with the link sees. Built field by field (see the API's
 * public mapper) - never the stored row - so nothing private (owner, ids,
 * project, stitching progress, conversion details) can leak.
 */
export interface PublicPattern {
  token: string;
  title: string;
  description: string | null;
  type: PatternType;
  width: number;
  height: number;
  palette: PaletteEntry[];
  grid: EncodedRow[];
  meta: PublicPatternMeta;
  /** Gallery licence; null for a link-only share. */
  licence: GalleryLicence | null;
  creditName: string | null;
  canCopy: boolean;
  copyCount: number;
  likeCount: number;
  /** In the gallery with comments turned on (likes and comments need a gallery listing). */
  commentsEnabled: boolean;
  publishedAt: string | null;
}

export interface PublicPatternMeta {
  fabricCount?: number;
  drillSizeMm?: number;
  drillShape?: DrillShape;
  beadCatalogueId?: string;
  boardPegs?: number;
  backstitches?: Backstitch[];
  partialStitches?: PartialStitch[];
  /** Mosaics: what the pieces are and their size, so the colour key counts the right things. */
  mosaicMaterial?: MosaicMaterial;
  tileSizeMm?: number;
}

/** A small, downsampled picture of a pattern for gallery cards. */
export interface PatternPreview {
  width: number;
  height: number;
  /** Hex colours; grid cells index into this. */
  colors: string[];
  grid: EncodedRow[];
}

export interface GalleryCard {
  token: string;
  title: string;
  type: PatternType;
  width: number;
  height: number;
  licence: GalleryLicence;
  creditName: string | null;
  copyCount: number;
  likeCount: number;
  publishedAt: string;
  preview: PatternPreview;
}

export type GallerySort = 'newest' | 'most_copied' | 'most_liked';

export const GALLERY_SORT_VALUES: readonly GallerySort[] = ['newest', 'most_copied', 'most_liked'];

export interface GalleryPage {
  items: GalleryCard[];
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface CopySharedPatternDto {
  /** Project to copy into; a new project is created when absent. */
  projectId?: string;
}

export interface ReportPatternDto {
  reason: ReportReason;
  details?: string;
}
