import type { EncodedRow } from '../models/grid';
import type { PaletteEntry } from '../models/palette.model';
import type { PatternType } from '../models/pattern.model';
import type { PublicComment } from './community.dto';

/** Most parts a stitch-along chart can be split into. */
export const SAL_MAX_PARTS = 12;
export const SAL_TITLE_MAX_LENGTH = 120;
export const SAL_DESCRIPTION_MAX_LENGTH = 2000;
export const SAL_CREDIT_MAX_LENGTH = 60;
/** Furthest ahead a part may unlock. */
export const SAL_MAX_SCHEDULE_MS = 2 * 366 * 24 * 60 * 60 * 1000;
/** Shown for the host when they gave no credit name (their account name stays private). */
export const SAL_HOST_NAME = 'Host';

/** A band of chart rows: `rowStart` inclusive, `rowEnd` exclusive. */
export interface RowBand {
  rowStart: number;
  rowEnd: number;
}

/**
 * Splits a chart of `height` rows into `parts` horizontal bands of equal
 * height, top to bottom. When the rows do not divide evenly the first
 * `height % parts` bands get one extra row, so bands differ by at most one
 * row. Returns null when that is impossible (fewer rows than parts, or a
 * part count outside 1..SAL_MAX_PARTS).
 *
 * Row bands are used rather than colour groups because every part is then a
 * contiguous piece of fabric the stitcher can finish, park and count from,
 * and the split never depends on how many colours the pattern has.
 */
export function splitRowBands(height: number, parts: number): RowBand[] | null {
  if (!Number.isInteger(height) || !Number.isInteger(parts)) return null;
  if (parts < 1 || parts > SAL_MAX_PARTS || height < parts) return null;
  const base = Math.floor(height / parts);
  const extra = height % parts;
  const bands: RowBand[] = [];
  let row = 0;
  for (let i = 0; i < parts; i++) {
    const size = base + (i < extra ? 1 : 0);
    bands.push({ rowStart: row, rowEnd: row + size });
    row += size;
  }
  return bands;
}

/**
 * Checks a part schedule: one ISO date per part, never earlier than the part
 * before it. Returns a problem in words, or null when it is fine.
 */
export function findScheduleProblem(dates: readonly string[], parts: number): string | null {
  if (dates.length !== parts) return `Give one unlock date for each of the ${parts} parts`;
  let previous = -Infinity;
  for (let i = 0; i < dates.length; i++) {
    const t = Date.parse(dates[i]);
    if (Number.isNaN(t)) return `Part ${i + 1} needs a valid date`;
    if (t < previous) return `Part ${i + 1} cannot unlock before part ${i}`;
    previous = t;
  }
  return null;
}

/** Part content: the rows of one band, with only the colours it uses (re-indexed). */
export interface SalPartContent {
  width: number;
  height: number;
  rows: EncodedRow[];
  palette: PaletteEntry[];
}

export interface SalPartView {
  /** 0-based; screens show index + 1. */
  index: number;
  rowStart: number;
  rowEnd: number;
  /** UTC ISO timestamp. */
  unlocksAt: string;
  /** Computed by the API from its clock. */
  unlocked: boolean;
  /** Participants who marked this part done. */
  doneCount: number;
  /** Display names of finishers who chose to show their name; everyone else is a count only. */
  finishedNames: string[];
  /** Whether the viewer marked it done; null when the viewer is not a participant. */
  doneByMe: boolean | null;
  /**
   * The chart rows for this part: only for participants once it has unlocked,
   * and for the host. Null otherwise, so nothing leaks before its date.
   */
  content: SalPartContent | null;
}

export type SalViewerRole = 'host' | 'participant' | null;

/** A stitch-along in lists. No user or pattern ids, no chart. */
export interface SalSummary {
  id: string;
  title: string;
  description: string | null;
  hostName: string;
  type: PatternType;
  width: number;
  height: number;
  partCount: number;
  participantCount: number;
  /** First and last unlock dates (UTC ISO). */
  startsAt: string;
  endsAt: string;
  /** The viewer's relation to it (null when signed out or neither). */
  role: SalViewerRole;
}

export interface SalDetail extends SalSummary {
  /** Host, or another participant: joined. */
  joined: boolean;
  /** The viewer's choice to show their name next to parts they finish. */
  showName: boolean;
  parts: SalPartView[];
  /** The next part to unlock, or null when all have. */
  nextUnlockAt: string | null;
  /** The API's clock when it answered, so countdowns can correct for skew. */
  serverTime: string;
}

/** A host's post on the stitch-along page: plain text, the same rules as comments. */
export type SalUpdate = Pick<PublicComment, 'id' | 'body' | 'createdAt'>;

/** One of the host's own patterns, offered by the create wizard. */
export interface SalHostPattern {
  patternId: string;
  name: string;
  type: PatternType;
  width: number;
  height: number;
}

export interface CreateSalDto {
  patternId: string;
  title: string;
  description?: string;
  creditName?: string;
  /** One UTC ISO date per part, in order; the part count is its length. */
  unlockDates: string[];
}

export interface UpdateSalDto {
  title?: string;
  description?: string;
  creditName?: string;
  /** New dates for every part; dates of parts that already unlocked must stay as they are. */
  unlockDates?: string[];
}

export interface SalParticipationDto {
  showName?: boolean;
}

export interface SalProgressDto {
  done: boolean;
}

export interface SalUpdateBodyDto {
  body: string;
}
