import type { ModerationOutcome, ModerationReport } from './moderation.dto';
import type { ReportReason } from './sharing.dto';

/** Longest comment, in characters (Unicode code points), after trimming. */
export const COMMENT_MAX_LENGTH = 1000;

/** How long after posting the author may still edit a comment. */
export const COMMENT_EDIT_WINDOW_MS = 15 * 60 * 1000;

/** Open reports from different users after which a comment is hidden pending review. */
export const COMMENT_REPORT_HIDE_THRESHOLD = 3;

/** Shown in place of the author of a comment whose account was deleted. */
export const DELETED_USER_NAME = 'Deleted user';

/** Shown for the pattern's own author when the listing has no credit name. */
export const PATTERN_AUTHOR_NAME = 'Pattern author';

/**
 * Trims a comment and checks its length, the same way on the client and the
 * API. Returns the text to store, or null when it is empty or too long.
 */
export function normalizeCommentBody(raw: string): string | null {
  const body = raw.replace(/\r\n?/g, '\n').trim();
  if (body.length === 0 || body.includes('\u0000')) return null;
  return Array.from(body).length <= COMMENT_MAX_LENGTH ? body : null;
}

/** Whether a comment posted at `createdAt` may still be edited at `now`. */
export function withinCommentEditWindow(createdAt: string | Date, now: number): boolean {
  return now - new Date(createdAt).getTime() <= COMMENT_EDIT_WINDOW_MS;
}

/** The signed-in viewer's like on a published pattern. */
export interface LikeState {
  liked: boolean;
  likeCount: number;
  /** False for the pattern's owner and for patterns that are not open to likes. */
  canLike: boolean;
}

/**
 * A comment as anyone can see it. No user ids or emails: the author is a
 * display name, and `mine` / `canDelete` / `editableUntil` describe what the
 * current viewer may do.
 */
export interface PublicComment {
  id: string;
  body: string;
  /** The commenter's display name, the pattern's credit name for its author, or "Deleted user". */
  authorName: string;
  /** Posted by the pattern's author. */
  byPatternAuthor: boolean;
  createdAt: string;
  editedAt: string | null;
  /** Posted by the current viewer. */
  mine: boolean;
  /** Until when the viewer may edit it (their own comments only); null otherwise. */
  editableUntil: string | null;
  /** The viewer wrote it, owns the pattern, or moderates. */
  canDelete: boolean;
  /** Signed in and not the author. */
  canReport: boolean;
}

export interface CommentPage {
  items: PublicComment[];
  /** Pass back as `cursor` for older comments; null on the last page. */
  nextCursor: string | null;
  /** False when the pattern is not in the gallery or its owner turned comments off. */
  commentsEnabled: boolean;
  /** The viewer is signed in and the pattern currently takes new comments. */
  canComment: boolean;
}

export interface CreateCommentDto {
  body: string;
}

export interface UpdateCommentDto {
  body: string;
}

export interface ReportCommentDto {
  reason: ReportReason;
  details?: string;
}

export interface ReportCommentResult {
  received: true;
  hiddenPendingReview: boolean;
}

export interface SetCommentsEnabledDto {
  enabled: boolean;
}

/** Someone who liked the owner's pattern: display name only. */
export interface PatternLiker {
  name: string;
  likedAt: string;
}

export interface PatternLikerPage {
  items: PatternLiker[];
  nextCursor: string | null;
  likeCount: number;
}

// ---- Moderation ------------------------------------------------------------

/** One reported comment in the review queue, with its open reports. */
export interface ModerationCommentItem {
  commentId: string;
  body: string;
  authorName: string;
  createdAt: string;
  /** Hidden from everyone after COMMENT_REPORT_HIDE_THRESHOLD open reports. */
  hiddenPendingReview: boolean;
  pattern: {
    /** Share token while the link works; null once revoked. */
    token: string | null;
    title: string;
  };
  openReportCount: number;
  oldestOpenReportAt: string;
  reports: ModerationReport[];
}

export interface ModerationCommentPage {
  items: ModerationCommentItem[];
  nextCursor: string | null;
}

export interface ResolveCommentReportsDto {
  outcome: ModerationOutcome;
  note?: string;
}

export interface ResolveCommentReportsResult {
  resolved: number;
  /** `visible` after a dismissal, `removed` after a removal. */
  comment: 'visible' | 'removed';
}
