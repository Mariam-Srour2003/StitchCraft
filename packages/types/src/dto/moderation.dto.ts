import type { PatternType } from '../models/pattern.model';
import type { PatternPreview, PublicPattern, ReportReason } from './sharing.dto';

/** How a moderator answers the open reports on a pattern. */
export type ModerationOutcome = 'dismissed' | 'removed';

export const MODERATION_OUTCOME_VALUES: readonly ModerationOutcome[] = ['dismissed', 'removed'];

/** Where a reported pattern stands in the gallery right now. */
export type ModerationListingState = 'published' | 'hidden' | 'not_listed';

export interface ModerationReport {
  id: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
}

/** One reported pattern in the review queue, with its open reports. */
export interface ModerationQueueItem {
  patternId: string;
  /** Share token while the link works; null once revoked. */
  token: string | null;
  title: string;
  type: PatternType;
  width: number;
  height: number;
  preview: PatternPreview;
  listing: ModerationListingState;
  openReportCount: number;
  oldestOpenReportAt: string;
  /** The oldest open reports (at most MODERATION_REPORTS_PER_ITEM). */
  reports: ModerationReport[];
}

export interface ModerationQueuePage {
  items: ModerationQueueItem[];
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

/** Full detail for reviewing one reported pattern. */
export interface ModerationPatternView extends Omit<ModerationQueueItem, 'preview'> {
  pattern: PublicPattern;
  /** True once a moderator has removed it from the gallery (the owner cannot republish). */
  removedFromGallery: boolean;
}

export interface ResolveReportsDto {
  outcome: ModerationOutcome;
  /**
   * Dismiss only these open reports (same pattern). Omit to resolve every
   * open report. Not allowed with `removed`, which answers all of them.
   */
  reportIds?: string[];
  /** With `removed`: also revoke the share link, so old links 404. */
  revokeLink?: boolean;
  note?: string;
}

export interface ResolveReportsResult {
  resolved: number;
  /** Open reports left on the pattern afterwards. */
  openReportCount: number;
  listing: ModerationListingState;
  linkRevoked: boolean;
}

/** Open reports shown per queue item. */
export const MODERATION_REPORTS_PER_ITEM = 20;
