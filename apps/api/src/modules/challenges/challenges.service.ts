import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  ChallengeDetail,
  ChallengeEntryCard,
  ChallengeEntryPage,
  ChallengeEntrySort,
  ChallengeStatus,
  ChallengeSummary,
  EligiblePattern,
  PatternType,
  UserRole,
} from '@hobbygrid/types';
import {
  CHALLENGE_DEFAULT_MAX_ENTRIES,
  CHALLENGE_FAVOURITES_COUNT,
  CHALLENGE_MAX_DURATION_MS,
  canModerate,
  challengeStatus,
  compareFavourites,
} from '@hobbygrid/types';

import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { decodeOffsetCursor, encodeOffsetCursor } from '../community/comment-cursor';
import type { ChallengeRow, EntryRow } from './challenge.mapper';
import {
  ENTRY_SELECT,
  toChallengeSummary,
  toEntryCard,
  VISIBLE_ENTRY_WHERE,
} from './challenge.mapper';
import { ChallengeRateLimits } from './challenge-rate-limits';
import type { CreateChallengeDto, UpdateChallengeDto } from './dto/challenge-fields.dto';
import {
  CHALLENGE_ENTRIES_DEFAULT_PAGE_SIZE,
  CHALLENGE_ENTRIES_MAX_PAGE_SIZE,
} from './dto/challenge-queries.dto';

/** Challenges listed per status. */
export const CHALLENGE_LIST_LIMIT = 50;

/** The viewer's own patterns considered for the submit dialog. */
const ELIGIBLE_PATTERNS_LIMIT = 200;

const SUMMARY_SELECT = {
  id: true,
  title: true,
  theme: true,
  description: true,
  allowedCrafts: true,
  maxEntriesPerUser: true,
  startsAt: true,
  endsAt: true,
  _count: { select: { entries: { where: VISIBLE_ENTRY_WHERE } } },
} as const;

interface OwnedPatternRow {
  id: string;
  shareToken: string | null;
  galleryRemovedAt: Date | null;
  project: { userId: string };
  galleryListing: { title: string; craftType: PatternType | string; hiddenAt: Date | null } | null;
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}

/** The per-user limit trigger in the add_challenges_and_sals migration. */
function isEntryLimitViolation(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.includes('challenge entry limit reached');
}

/** Orders for the entry grid; `most_liked` breaks ties like the favourites. */
function entryOrder(sort: ChallengeEntrySort) {
  return sort === 'newest'
    ? [{ submittedAt: 'desc' as const }, { id: 'desc' as const }]
    : [
        { pattern: { likeCount: 'desc' as const } },
        { submittedAt: 'asc' as const },
        { id: 'asc' as const },
      ];
}

/**
 * Themed, time-boxed challenges. Moderators create them; signed-in users
 * enter their own gallery patterns while one is open. Open/closed always
 * comes from the server clock.
 */
@Injectable()
export class ChallengesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly limits: ChallengeRateLimits,
  ) {}

  // ---- Public ----------------------------------------------------------------

  /**
   * Open challenges (ending soonest first), then upcoming (starting soonest
   * first), then ended (most recent first). `status` picks one group.
   */
  async list(status?: ChallengeStatus): Promise<ChallengeSummary[]> {
    const now = this.clock.date();
    const groups: Record<ChallengeStatus, { where: object; orderBy: object[] }> = {
      open: {
        where: { startsAt: { lte: now }, endsAt: { gt: now } },
        orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
      },
      upcoming: {
        where: { startsAt: { gt: now } },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      },
      ended: { where: { endsAt: { lte: now } }, orderBy: [{ endsAt: 'desc' }, { id: 'desc' }] },
    };
    const wanted: ChallengeStatus[] = status ? [status] : ['open', 'upcoming', 'ended'];
    const out: ChallengeSummary[] = [];
    for (const key of wanted) {
      const rows = (await this.prisma.challenge.findMany({
        ...groups[key],
        take: CHALLENGE_LIST_LIMIT,
        select: SUMMARY_SELECT,
      })) as ChallengeRow[];
      out.push(...rows.map((row) => toChallengeSummary(row, now.getTime())));
    }
    return out;
  }

  async detail(viewerId: string | null, id: string): Promise<ChallengeDetail> {
    const row = await this.find(id);
    const now = this.clock.now();
    const summary = toChallengeSummary(row, now);
    const myEntryCount = viewerId
      ? await this.prisma.challengeEntry.count({ where: { challengeId: id, userId: viewerId } })
      : 0;

    let favourites: ChallengeEntryCard[] | null = null;
    if (summary.status === 'ended') {
      const rows = (await this.prisma.challengeEntry.findMany({
        where: { challengeId: id, ...VISIBLE_ENTRY_WHERE },
        orderBy: entryOrder('most_liked'),
        take: CHALLENGE_FAVOURITES_COUNT,
        select: ENTRY_SELECT,
      })) as (EntryRow & { pattern: { likeCount: number } })[];
      favourites = [...rows]
        .sort((a, b) =>
          compareFavourites(
            { ...a, likeCount: a.pattern.likeCount },
            { ...b, likeCount: b.pattern.likeCount },
          ),
        )
        .slice(0, CHALLENGE_FAVOURITES_COUNT)
        .map((entry) => toEntryCard(entry, viewerId));
    }

    return {
      ...summary,
      canEdit: viewerId !== null && canModerate(await this.roleOf(viewerId)),
      myEntryCount,
      canSubmit:
        viewerId !== null && summary.status === 'open' && myEntryCount < row.maxEntriesPerUser,
      favourites,
      serverTime: new Date(now).toISOString(),
    };
  }

  /** Visible entries as a gallery grid, newest or most liked first, paged by offset. */
  async entries(
    viewerId: string | null,
    id: string,
    query: { sort?: ChallengeEntrySort; cursor?: string; limit?: number },
  ): Promise<ChallengeEntryPage> {
    const row = await this.find(id);
    const limit = Math.min(
      query.limit ?? CHALLENGE_ENTRIES_DEFAULT_PAGE_SIZE,
      CHALLENGE_ENTRIES_MAX_PAGE_SIZE,
    );
    const offset = query.cursor ? decodeOffsetCursor(query.cursor) : 0;
    const rows = (await this.prisma.challengeEntry.findMany({
      where: { challengeId: id, ...VISIBLE_ENTRY_WHERE },
      orderBy: entryOrder(query.sort ?? 'newest'),
      skip: offset,
      take: limit + 1,
      select: ENTRY_SELECT,
    })) as EntryRow[];
    return {
      items: rows.slice(0, limit).map((entry) => toEntryCard(entry, viewerId)),
      nextCursor: rows.length > limit ? encodeOffsetCursor(offset + limit) : null,
      locked: challengeStatus(row.startsAt, row.endsAt, this.clock.now()) === 'ended',
    };
  }

  // ---- Entrants --------------------------------------------------------------

  /** The viewer's gallery patterns, each saying whether it can enter this challenge. */
  async eligiblePatterns(userId: string, id: string): Promise<EligiblePattern[]> {
    const challenge = await this.find(id);
    const patterns = (await this.prisma.pattern.findMany({
      where: {
        project: { userId },
        shareToken: { not: null },
        galleryRemovedAt: null,
        galleryListing: { is: { hiddenAt: null } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: ELIGIBLE_PATTERNS_LIMIT,
      select: { id: true, galleryListing: { select: { title: true, craftType: true } } },
    })) as {
      id: string;
      galleryListing: { title: string; craftType: PatternType | string };
    }[];
    const entered = new Set(
      (
        (await this.prisma.challengeEntry.findMany({
          where: { challengeId: id, userId },
          select: { patternId: true },
        })) as { patternId: string }[]
      ).map((e) => e.patternId),
    );
    const allowed = challenge.allowedCrafts ?? [];
    return patterns.map((p) => {
      const type = p.galleryListing.craftType as PatternType;
      const isEntered = entered.has(p.id);
      let reason: string | null = null;
      if (isEntered) reason = 'Already entered';
      else if (allowed.length > 0 && !allowed.includes(type)) {
        reason = 'This craft is not part of the challenge';
      }
      return { patternId: p.id, title: p.galleryListing.title, type, entered: isEntered, reason };
    });
  }

  /**
   * Enters one of the caller's gallery patterns. Refused unless the
   * challenge is open now, the pattern is theirs and visible in the gallery,
   * its craft is allowed, it is not already entered and the caller has
   * entries left. A database trigger repeats the per-user limit so two
   * submissions at once cannot both slip through.
   */
  async submit(userId: string, id: string, patternId: string): Promise<ChallengeEntryCard> {
    const challenge = await this.find(id);
    this.assertOpen(challenge);

    const pattern = (await this.prisma.pattern.findUnique({
      where: { id: patternId },
      select: {
        id: true,
        shareToken: true,
        galleryRemovedAt: true,
        project: { select: { userId: true } },
        galleryListing: { select: { title: true, craftType: true, hiddenAt: true } },
      },
    })) as OwnedPatternRow | null;
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId) {
      throw new ForbiddenException('You can only enter your own patterns');
    }
    if (
      !pattern.galleryListing ||
      !pattern.shareToken ||
      pattern.galleryRemovedAt ||
      pattern.galleryListing.hiddenAt
    ) {
      throw new BadRequestException(
        'Only patterns that are published in the gallery can be entered',
      );
    }
    const allowed = challenge.allowedCrafts ?? [];
    if (allowed.length > 0 && !allowed.includes(pattern.galleryListing.craftType)) {
      throw new BadRequestException('This challenge does not take that craft');
    }

    const mine = await this.prisma.challengeEntry.count({ where: { challengeId: id, userId } });
    if (mine >= challenge.maxEntriesPerUser) {
      throw new ConflictException(
        challenge.maxEntriesPerUser === 1
          ? 'You have already entered this challenge'
          : `You can enter at most ${challenge.maxEntriesPerUser} patterns in this challenge`,
      );
    }
    this.limits.entry(userId);

    try {
      const row = (await this.prisma.challengeEntry.create({
        data: { challengeId: id, patternId, userId, submittedAt: this.clock.date() },
        select: ENTRY_SELECT,
      })) as EntryRow;
      return toEntryCard(row, userId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('This pattern is already entered in this challenge');
      }
      if (isEntryLimitViolation(error)) {
        throw new ConflictException('You have no entries left in this challenge');
      }
      throw error;
    }
  }

  /** Withdraws one's own entry while the challenge is open. Entries lock when it ends. */
  async withdraw(userId: string, id: string, entryId: string): Promise<void> {
    const challenge = await this.find(id);
    const entry = (await this.prisma.challengeEntry.findUnique({
      where: { id: entryId },
      select: { challengeId: true, userId: true },
    })) as { challengeId: string; userId: string } | null;
    if (!entry || entry.challengeId !== id) throw new NotFoundException('Entry not found');
    if (entry.userId !== userId)
      throw new ForbiddenException('You can only withdraw your own entries');
    this.assertOpen(challenge);
    this.limits.entry(userId);
    await this.prisma.challengeEntry.delete({ where: { id: entryId } });
  }

  // ---- Moderators ------------------------------------------------------------

  async create(moderatorId: string, dto: CreateChallengeDto): Promise<ChallengeDetail> {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.checkDates(startsAt, endsAt);
    if (endsAt.getTime() <= this.clock.now()) {
      throw new BadRequestException('The end date is already in the past');
    }
    const row = (await this.prisma.challenge.create({
      data: {
        title: dto.title,
        theme: dto.theme,
        description: dto.description,
        allowedCrafts: dto.allowedCrafts ?? [],
        maxEntriesPerUser: dto.maxEntriesPerUser ?? CHALLENGE_DEFAULT_MAX_ENTRIES,
        startsAt,
        endsAt,
        createdById: moderatorId,
      },
      select: { id: true },
    })) as { id: string };
    return this.detail(moderatorId, row.id);
  }

  /**
   * Edits a challenge. Text, crafts and the entry limit can change at any
   * time (existing entries stay). Once a challenge has ended its dates are
   * locked, so it cannot be reopened.
   */
  async update(moderatorId: string, id: string, dto: UpdateChallengeDto): Promise<ChallengeDetail> {
    const row = await this.find(id);
    const changingDates = dto.startsAt !== undefined || dto.endsAt !== undefined;
    const data: Record<string, unknown> = {};
    if (changingDates) {
      if (challengeStatus(row.startsAt, row.endsAt, this.clock.now()) === 'ended') {
        throw new ForbiddenException('This challenge has ended; its dates are locked');
      }
      const startsAt = dto.startsAt ? new Date(dto.startsAt) : row.startsAt;
      const endsAt = dto.endsAt ? new Date(dto.endsAt) : row.endsAt;
      this.checkDates(startsAt, endsAt);
      data.startsAt = startsAt;
      data.endsAt = endsAt;
    }
    for (const key of [
      'title',
      'theme',
      'description',
      'allowedCrafts',
      'maxEntriesPerUser',
    ] as const) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    if (Object.keys(data).length > 0) {
      await this.prisma.challenge.update({ where: { id }, data });
    }
    return this.detail(moderatorId, id);
  }

  async remove(id: string): Promise<void> {
    await this.find(id);
    await this.prisma.challenge.delete({ where: { id } });
  }

  // ---- Helpers ---------------------------------------------------------------

  private assertOpen(challenge: ChallengeRow): void {
    const status = challengeStatus(challenge.startsAt, challenge.endsAt, this.clock.now());
    if (status === 'upcoming') throw new ForbiddenException('This challenge has not started yet');
    if (status === 'ended') {
      throw new ForbiddenException('This challenge has ended; its entries are locked');
    }
  }

  private checkDates(startsAt: Date, endsAt: Date): void {
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('The end date must be after the start date');
    }
    if (endsAt.getTime() - startsAt.getTime() > CHALLENGE_MAX_DURATION_MS) {
      throw new BadRequestException('A challenge can run for at most a year');
    }
  }

  private async find(id: string): Promise<ChallengeRow> {
    const row = (await this.prisma.challenge.findUnique({
      where: { id },
      select: SUMMARY_SELECT,
    })) as ChallengeRow | null;
    if (!row) throw new NotFoundException('Challenge not found');
    return row;
  }

  private async roleOf(userId: string): Promise<UserRole | null> {
    const user = (await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })) as { role: UserRole } | null;
    return user?.role ?? null;
  }
}
