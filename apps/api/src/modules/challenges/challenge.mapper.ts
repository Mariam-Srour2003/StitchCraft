import type {
  ChallengeEntryCard,
  ChallengeSummary,
  EncodedRow,
  PaletteEntry,
  PatternType,
} from '@hobbygrid/types';
import { challengeStatus } from '@hobbygrid/types';

import { buildPatternPreview } from '../sharing/pattern-preview';

/** The challenge columns the public views read. `createdById` is never among them. */
export interface ChallengeRow {
  id: string;
  title: string;
  theme: string;
  description: string;
  allowedCrafts: (PatternType | string)[] | null;
  maxEntriesPerUser: number;
  startsAt: Date;
  endsAt: Date;
  _count?: { entries: number };
}

export interface EntryRow {
  id: string;
  userId: string;
  submittedAt: Date;
  pattern: {
    width: number;
    height: number;
    palette: unknown;
    grid: unknown;
    shareToken: string | null;
    likeCount: number;
    galleryListing: { title: string; craftType: PatternType | string; creditName: string | null };
  };
}

/**
 * Entries that are still in the gallery: shared by link, listed, not hidden
 * after reports and not removed by a moderator. Anything else disappears
 * from the challenge (and comes back if a hide is dismissed).
 */
export const VISIBLE_ENTRY_WHERE = {
  pattern: {
    shareToken: { not: null },
    galleryRemovedAt: null,
    galleryListing: { is: { hiddenAt: null } },
  },
} as const;

/** Columns an entry card needs. No owner, project or private meta. */
export const ENTRY_SELECT = {
  id: true,
  userId: true,
  submittedAt: true,
  pattern: {
    select: {
      width: true,
      height: true,
      palette: true,
      grid: true,
      shareToken: true,
      likeCount: true,
      galleryListing: { select: { title: true, craftType: true, creditName: true } },
    },
  },
} as const;

export function toChallengeSummary(row: ChallengeRow, now: number): ChallengeSummary {
  return {
    id: row.id,
    title: row.title,
    theme: row.theme,
    description: row.description,
    allowedCrafts: (row.allowedCrafts ?? []) as PatternType[],
    maxEntriesPerUser: row.maxEntriesPerUser,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: challengeStatus(row.startsAt, row.endsAt, now),
    entryCount: row._count?.entries ?? 0,
  };
}

/** Picks every public field explicitly; `userId` is only used to set `mine`. */
export function toEntryCard(row: EntryRow, viewerId: string | null): ChallengeEntryCard {
  const p = row.pattern;
  return {
    id: row.id,
    token: p.shareToken ?? '',
    title: p.galleryListing.title,
    type: p.galleryListing.craftType as PatternType,
    width: p.width,
    height: p.height,
    creditName: p.galleryListing.creditName,
    likeCount: p.likeCount,
    submittedAt: row.submittedAt.toISOString(),
    preview: buildPatternPreview(
      p.grid as EncodedRow[],
      p.width,
      p.height,
      p.palette as PaletteEntry[],
    ),
    mine: viewerId !== null && row.userId === viewerId,
  };
}
