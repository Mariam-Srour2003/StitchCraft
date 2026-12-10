import type { PatternType } from '../models/pattern.model';
import type { PatternPreview } from './sharing.dto';

/** Longest challenge title / theme / description, in characters. */
export const CHALLENGE_TITLE_MAX_LENGTH = 120;
export const CHALLENGE_THEME_MAX_LENGTH = 80;
export const CHALLENGE_DESCRIPTION_MAX_LENGTH = 2000;

/** Entries one user may have in one challenge, unless the challenge says otherwise. */
export const CHALLENGE_DEFAULT_MAX_ENTRIES = 1;
/** Upper bound a moderator may set for entries per user. */
export const CHALLENGE_MAX_ENTRIES_LIMIT = 10;
/** How many entries the "Community favourites" podium shows once a challenge ends. */
export const CHALLENGE_FAVOURITES_COUNT = 3;
/** Longest a challenge may run. */
export const CHALLENGE_MAX_DURATION_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * Where a challenge stands at `now`. Open from `startsAt` (inclusive) until
 * `endsAt` (exclusive). Always computed by the API from its own clock; the
 * client only displays it.
 */
export type ChallengeStatus = 'upcoming' | 'open' | 'ended';

export const CHALLENGE_STATUS_VALUES: readonly ChallengeStatus[] = ['upcoming', 'open', 'ended'];

export function challengeStatus(
  startsAt: string | Date,
  endsAt: string | Date,
  now: number,
): ChallengeStatus {
  if (now < new Date(startsAt).getTime()) return 'upcoming';
  if (now < new Date(endsAt).getTime()) return 'open';
  return 'ended';
}

/** How entries on a challenge page are ordered. */
export type ChallengeEntrySort = 'newest' | 'most_liked';

export const CHALLENGE_ENTRY_SORT_VALUES: readonly ChallengeEntrySort[] = ['newest', 'most_liked'];

/**
 * Orders entries for the "Community favourites": most likes first, ties go to
 * the earlier submission, then the entry id so the order is stable.
 */
export function compareFavourites(
  a: { likeCount: number; submittedAt: string | Date; id: string },
  b: { likeCount: number; submittedAt: string | Date; id: string },
): number {
  if (a.likeCount !== b.likeCount) return b.likeCount - a.likeCount;
  const at = new Date(a.submittedAt).getTime();
  const bt = new Date(b.submittedAt).getTime();
  if (at !== bt) return at - bt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** A challenge as anyone sees it. No creator id or name. */
export interface ChallengeSummary {
  id: string;
  title: string;
  theme: string;
  description: string;
  /** Crafts that may enter; empty means every craft. */
  allowedCrafts: PatternType[];
  maxEntriesPerUser: number;
  /** UTC ISO timestamps; screens show them in the viewer's time zone. */
  startsAt: string;
  endsAt: string;
  status: ChallengeStatus;
  /** Visible entries (removed or hidden patterns are not counted). */
  entryCount: number;
}

export interface ChallengeDetail extends ChallengeSummary {
  /** The viewer moderates and may edit the challenge. */
  canEdit: boolean;
  /** Entries the signed-in viewer has in this challenge (0 when signed out). */
  myEntryCount: number;
  /** Signed in, the challenge is open and the viewer has entries left. */
  canSubmit: boolean;
  /** The top entries by likes once the challenge has ended; null before that. */
  favourites: ChallengeEntryCard[] | null;
  /** The API's clock when it answered, so countdowns can correct for skew. */
  serverTime: string;
}

/**
 * One entry as anyone sees it: the published pattern's public card fields,
 * addressed by its share token. No user or pattern ids.
 */
export interface ChallengeEntryCard {
  /** Entry id, used to withdraw one's own entry. */
  id: string;
  token: string;
  title: string;
  type: PatternType;
  width: number;
  height: number;
  creditName: string | null;
  likeCount: number;
  submittedAt: string;
  preview: PatternPreview;
  /** Submitted by the current viewer. */
  mine: boolean;
}

export interface ChallengeEntryPage {
  items: ChallengeEntryCard[];
  nextCursor: string | null;
  /** Entries can no longer be added or withdrawn (the challenge has ended). */
  locked: boolean;
}

/** One of the viewer's own gallery patterns, offered in the submit dialog. */
export interface EligiblePattern {
  patternId: string;
  title: string;
  type: PatternType;
  /** Already entered in this challenge. */
  entered: boolean;
  /** Why it cannot be entered (craft not allowed, already entered), or null. */
  reason: string | null;
}

export interface CreateChallengeDto {
  title: string;
  theme: string;
  description: string;
  allowedCrafts?: PatternType[];
  maxEntriesPerUser?: number;
  startsAt: string;
  endsAt: string;
}

export type UpdateChallengeDto = Partial<CreateChallengeDto>;

export interface SubmitChallengeEntryDto {
  patternId: string;
}
