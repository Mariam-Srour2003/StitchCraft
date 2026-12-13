import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import type {
  EncodedRow,
  PaletteEntry,
  PatternType,
  SalDetail,
  SalHostPattern,
  SalPartView,
  SalSummary,
  SalUpdate,
  SalViewerRole,
} from '@hobbygrid/types';
import {
  COMMENT_MAX_LENGTH,
  findScheduleProblem,
  normalizeCommentBody,
  SAL_HOST_NAME,
  SAL_MAX_PARTS,
  SAL_MAX_SCHEDULE_MS,
  splitRowBands,
} from '@hobbygrid/types';

import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { CommunityRateLimits } from '../community/community-rate-limits';
import type { CreateSalDto, UpdateSalDto } from './dto/sal.dto';
import { buildPartContent } from './sal-part-content';
import { SalRateLimits } from './sal-rate-limits';

/** Stitch-alongs per list. */
export const SAL_LIST_LIMIT = 50;
/** Host updates shown on a stitch-along page, newest first. */
export const SAL_UPDATES_LIMIT = 50;
/** Opted-in finisher names returned per part. */
export const SAL_NAMES_PER_PART = 50;
/** How far in the past the first unlock date may be when scheduling (clock skew, slow forms). */
export const SAL_SCHEDULE_GRACE_MS = 5 * 60_000;
/** The host's patterns offered by the create wizard. */
const HOST_PATTERNS_LIMIT = 200;

interface PartRow {
  id: string;
  index: number;
  rowStart: number;
  rowEnd: number;
  unlocksAt: Date;
}

/** The columns read for a stitch-along. The ids only decide roles and load the chart; toSalSummary never copies them. */
interface SalRow {
  id: string;
  hostId: string;
  patternId: string;
  title: string;
  description: string | null;
  creditName: string | null;
  pattern: { type: PatternType | string; width: number; height: number };
  parts: PartRow[];
  _count: { participants: number };
  participants?: { userId: string; showName: boolean }[];
}

const PARTS_INCLUDE = {
  orderBy: { index: 'asc' as const },
  select: { id: true, index: true, rowStart: true, rowEnd: true, unlocksAt: true },
};

function salSelect(viewerId: string | null) {
  return {
    id: true,
    hostId: true,
    patternId: true,
    title: true,
    description: true,
    creditName: true,
    pattern: { select: { type: true, width: true, height: true } },
    parts: PARTS_INCLUDE,
    _count: { select: { participants: true } },
    // Only the viewer's own participation row, to tell them whether they joined.
    participants: {
      where: { userId: viewerId ?? '' },
      select: { userId: true, showName: true },
    },
  } as const;
}

function roleOf(row: SalRow, viewerId: string | null): SalViewerRole {
  if (viewerId === null) return null;
  if (row.hostId === viewerId) return 'host';
  return row.participants && row.participants.length > 0 ? 'participant' : null;
}

/** Builds the public summary field by field: no host id, pattern id or chart. */
export function toSalSummary(row: SalRow, viewerId: string | null): SalSummary {
  const first = row.parts[0];
  const last = row.parts[row.parts.length - 1];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    hostName: row.creditName ?? SAL_HOST_NAME,
    type: row.pattern.type as PatternType,
    width: row.pattern.width,
    height: row.pattern.height,
    partCount: row.parts.length,
    participantCount: row._count.participants,
    startsAt: first ? first.unlocksAt.toISOString() : '',
    endsAt: last ? last.unlocksAt.toISOString() : '',
    role: roleOf(row, viewerId),
  };
}

/**
 * Stitch-alongs: a host shares one of their own patterns in parts (bands of
 * rows), each unlocking on its own date as judged by the server clock.
 * Participants see a part's chart only once it has unlocked, tick parts off
 * and appear by name only if they opt in.
 */
@Injectable()
export class StitchAlongsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly limits: SalRateLimits,
    private readonly commentLimits: CommunityRateLimits,
  ) {}

  // ---- Browsing --------------------------------------------------------------

  async list(viewerId: string | null, scope: 'all' | 'mine' = 'all'): Promise<SalSummary[]> {
    if (scope === 'mine' && viewerId === null) {
      throw new UnauthorizedException('Sign in to see your stitch-alongs');
    }
    const where =
      scope === 'mine'
        ? {
            OR: [
              { hostId: viewerId as string },
              { participants: { some: { userId: viewerId as string } } },
            ],
          }
        : {};
    const rows = (await this.prisma.stitchAlong.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: SAL_LIST_LIMIT,
      select: salSelect(viewerId),
    })) as SalRow[];
    return rows.map((row) => toSalSummary(row, viewerId));
  }

  /**
   * The stitch-along page. Part charts are included only for the host (it is
   * their pattern) and for participants once the part has unlocked; everyone
   * else gets the schedule and counts.
   */
  async detail(viewerId: string | null, id: string): Promise<SalDetail> {
    const row = await this.find(id, viewerId);
    const now = this.clock.now();
    const role = roleOf(row, viewerId);
    const unlocked = (part: PartRow) => part.unlocksAt.getTime() <= now;
    const mayView = (part: PartRow) =>
      role === 'host' || (role === 'participant' && unlocked(part));

    const counts = (await this.prisma.salPartProgress.groupBy({
      by: ['partId'],
      where: { salId: id },
      _count: { _all: true },
    })) as unknown as { partId: string; _count: { _all: number } }[];
    const countByPart = new Map(counts.map((c) => [c.partId, c._count._all]));

    const named = (await this.prisma.salPartProgress.findMany({
      where: { salId: id, participant: { showName: true } },
      orderBy: [{ doneAt: 'asc' }, { userId: 'asc' }],
      take: SAL_NAMES_PER_PART * SAL_MAX_PARTS,
      select: { partId: true, participant: { select: { user: { select: { name: true } } } } },
    })) as { partId: string; participant: { user: { name: string } } }[];
    const namesByPart = new Map<string, string[]>();
    for (const n of named) {
      const list = namesByPart.get(n.partId) ?? [];
      if (list.length < SAL_NAMES_PER_PART) list.push(n.participant.user.name);
      namesByPart.set(n.partId, list);
    }

    // The host may also join their own stitch-along to tick parts off.
    const joined = (row.participants?.length ?? 0) > 0;
    let mine = new Set<string>();
    if (viewerId !== null && joined) {
      const rows = (await this.prisma.salPartProgress.findMany({
        where: { salId: id, userId: viewerId },
        select: { partId: true },
      })) as { partId: string }[];
      mine = new Set(rows.map((r) => r.partId));
    }

    // The chart is read only when some part will actually be shown.
    let chart: { grid: EncodedRow[]; palette: PaletteEntry[]; width: number } | null = null;
    if (row.parts.some(mayView)) {
      const pattern = (await this.prisma.pattern.findUnique({
        where: { id: row.patternId },
        select: { grid: true, palette: true, width: true },
      })) as { grid: unknown; palette: unknown; width: number } | null;
      if (pattern) {
        chart = {
          grid: pattern.grid as EncodedRow[],
          palette: pattern.palette as PaletteEntry[],
          width: pattern.width,
        };
      }
    }

    const parts: SalPartView[] = row.parts.map((part) => ({
      index: part.index,
      rowStart: part.rowStart,
      rowEnd: part.rowEnd,
      unlocksAt: part.unlocksAt.toISOString(),
      unlocked: unlocked(part),
      doneCount: countByPart.get(part.id) ?? 0,
      finishedNames: namesByPart.get(part.id) ?? [],
      doneByMe: joined ? mine.has(part.id) : null,
      content:
        chart && mayView(part)
          ? buildPartContent(chart.grid, chart.width, chart.palette, part)
          : null,
    }));
    const next = row.parts.find((part) => !unlocked(part));

    return {
      ...toSalSummary(row, viewerId),
      joined,
      showName: row.participants?.[0]?.showName ?? false,
      parts,
      nextUnlockAt: next ? next.unlocksAt.toISOString() : null,
      serverTime: new Date(now).toISOString(),
    };
  }

  // ---- Hosting ---------------------------------------------------------------

  /** The caller's own patterns, for the create wizard. */
  async hostPatterns(userId: string): Promise<SalHostPattern[]> {
    const rows = (await this.prisma.pattern.findMany({
      where: { project: { userId } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: HOST_PATTERNS_LIMIT,
      select: { id: true, name: true, type: true, width: true, height: true },
    })) as { id: string; name: string; type: PatternType; width: number; height: number }[];
    return rows.map((p) => ({
      patternId: p.id,
      name: p.name,
      type: p.type,
      width: p.width,
      height: p.height,
    }));
  }

  /**
   * Starts a stitch-along from one of the caller's patterns. The chart is
   * split into `unlockDates.length` bands of rows of equal height (see
   * splitRowBands); part i unlocks at unlockDates[i].
   */
  async create(userId: string, dto: CreateSalDto): Promise<SalDetail> {
    const pattern = (await this.prisma.pattern.findUnique({
      where: { id: dto.patternId },
      select: { id: true, height: true, project: { select: { userId: true } } },
    })) as { id: string; height: number; project: { userId: string } } | null;
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId) {
      throw new ForbiddenException('You can only host a stitch-along with your own pattern');
    }
    const bands = splitRowBands(pattern.height, dto.unlockDates.length);
    if (!bands) {
      throw new BadRequestException(
        `This chart has ${pattern.height} rows, so it can be split into at most ${Math.min(pattern.height, SAL_MAX_PARTS)} parts`,
      );
    }
    const dates = this.checkSchedule(dto.unlockDates, []);
    this.limits.create(userId);

    const created = (await this.prisma.stitchAlong.create({
      data: {
        hostId: userId,
        patternId: pattern.id,
        title: dto.title,
        description: dto.description || null,
        creditName: dto.creditName || null,
        parts: {
          create: bands.map((band, index) => ({ index, ...band, unlocksAt: dates[index] })),
        },
      },
      select: { id: true },
    })) as { id: string };
    return this.detail(userId, created.id);
  }

  /**
   * Host only. Title, description and credit can change at any time. New
   * unlock dates must keep every part that has already unlocked exactly
   * where it is (its chart is out), put the rest no earlier than now, and
   * stay in order. The number of parts is fixed.
   */
  async update(userId: string, id: string, dto: UpdateSalDto): Promise<SalDetail> {
    const row = await this.findHosted(userId, id);
    const ops: unknown[] = [];
    const data: Record<string, unknown> = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description || null;
    if (dto.creditName !== undefined) data.creditName = dto.creditName || null;
    if (Object.keys(data).length > 0) {
      ops.push(this.prisma.stitchAlong.update({ where: { id }, data }));
    }
    if (dto.unlockDates) {
      if (dto.unlockDates.length !== row.parts.length) {
        throw new BadRequestException(
          `This stitch-along has ${row.parts.length} parts; give one date for each`,
        );
      }
      const dates = this.checkSchedule(dto.unlockDates, row.parts);
      row.parts.forEach((part, i) => {
        if (dates[i].getTime() !== part.unlocksAt.getTime()) {
          ops.push(
            this.prisma.salPart.update({ where: { id: part.id }, data: { unlocksAt: dates[i] } }),
          );
        }
      });
    }
    if (ops.length > 0) await this.prisma.$transaction(ops as never);
    return this.detail(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.findHosted(userId, id);
    await this.prisma.stitchAlong.delete({ where: { id } });
  }

  // ---- Participants ----------------------------------------------------------

  /** Joins (or, when already joined, updates the name choice). Idempotent. */
  async join(userId: string, id: string, showName?: boolean): Promise<SalDetail> {
    await this.find(id, userId);
    this.limits.action(userId);
    await this.prisma.salParticipant.upsert({
      where: { salId_userId: { salId: id, userId } },
      create: { salId: id, userId, showName: showName ?? false, joinedAt: this.clock.date() },
      update: showName === undefined ? {} : { showName },
    });
    return this.detail(userId, id);
  }

  /** Changes whether the participant's name shows next to parts they finished. */
  async setShowName(userId: string, id: string, showName: boolean): Promise<SalDetail> {
    await this.findParticipant(userId, id);
    this.limits.action(userId);
    await this.prisma.salParticipant.update({
      where: { salId_userId: { salId: id, userId } },
      data: { showName },
    });
    return this.detail(userId, id);
  }

  /** Leaves: the participation row goes, and its progress with it (foreign-key cascade). */
  async leave(userId: string, id: string): Promise<void> {
    await this.find(id, userId);
    this.limits.action(userId);
    await this.prisma.salParticipant.deleteMany({ where: { salId: id, userId } });
  }

  /** Ticks a part done (or not). Participants only, and only once the part has unlocked. */
  async setProgress(userId: string, id: string, index: number, done: boolean): Promise<SalDetail> {
    const row = await this.findParticipant(userId, id);
    const part = row.parts.find((p) => p.index === index);
    if (!part) throw new NotFoundException('Part not found');
    if (part.unlocksAt.getTime() > this.clock.now()) {
      throw new ForbiddenException('This part has not unlocked yet');
    }
    this.limits.action(userId);
    if (done) {
      await this.prisma.salPartProgress.createMany({
        data: [{ partId: part.id, salId: id, userId, doneAt: this.clock.date() }],
        skipDuplicates: true,
      });
    } else {
      await this.prisma.salPartProgress.deleteMany({ where: { partId: part.id, userId } });
    }
    return this.detail(userId, id);
  }

  // ---- Host updates ----------------------------------------------------------

  async listUpdates(id: string): Promise<SalUpdate[]> {
    await this.find(id, null);
    const rows = (await this.prisma.salHostUpdate.findMany({
      where: { salId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: SAL_UPDATES_LIMIT,
      select: { id: true, body: true, createdAt: true },
    })) as { id: string; body: string; createdAt: Date }[];
    return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.createdAt.toISOString() }));
  }

  /** Host only. Plain text with the comment rules (1-1000 characters, comment rate limit). */
  async postUpdate(userId: string, id: string, raw: string): Promise<SalUpdate> {
    await this.findHosted(userId, id);
    const body = normalizeCommentBody(typeof raw === 'string' ? raw : '');
    if (body === null) {
      throw new BadRequestException(
        `An update must be between 1 and ${COMMENT_MAX_LENGTH} characters`,
      );
    }
    this.commentLimits.comment(userId);
    const row = (await this.prisma.salHostUpdate.create({
      data: { salId: id, body, createdAt: this.clock.date() },
      select: { id: true, body: true, createdAt: true },
    })) as { id: string; body: string; createdAt: Date };
    return { id: row.id, body: row.body, createdAt: row.createdAt.toISOString() };
  }

  async deleteUpdate(userId: string, id: string, updateId: string): Promise<void> {
    await this.findHosted(userId, id);
    const { count } = (await this.prisma.salHostUpdate.deleteMany({
      where: { id: updateId, salId: id },
    })) as { count: number };
    if (count === 0) throw new NotFoundException('Update not found');
  }

  // ---- Helpers ---------------------------------------------------------------

  /**
   * Parses and checks unlock dates: in order, within SAL_MAX_SCHEDULE_MS of
   * now, and - for parts that are still locked - not in the past. `current`
   * holds the existing parts when rescheduling: an unlocked part's date may
   * not move.
   */
  private checkSchedule(raw: string[], current: PartRow[]): Date[] {
    const problem = findScheduleProblem(raw, raw.length);
    if (problem) throw new BadRequestException(problem);
    const now = this.clock.now();
    const dates = raw.map((d) => new Date(d));
    dates.forEach((date, i) => {
      const existing = current[i];
      if (existing && existing.unlocksAt.getTime() <= now) {
        if (date.getTime() !== existing.unlocksAt.getTime()) {
          throw new BadRequestException(
            `Part ${i + 1} has already unlocked, so its date cannot change`,
          );
        }
        return;
      }
      if (date.getTime() < now - SAL_SCHEDULE_GRACE_MS) {
        throw new BadRequestException(`Part ${i + 1} cannot unlock in the past`);
      }
      if (date.getTime() > now + SAL_MAX_SCHEDULE_MS) {
        throw new BadRequestException(
          `Part ${i + 1} is scheduled too far ahead (two years at most)`,
        );
      }
    });
    return dates;
  }

  private async find(id: string, viewerId: string | null): Promise<SalRow> {
    const row = (await this.prisma.stitchAlong.findUnique({
      where: { id },
      select: salSelect(viewerId),
    })) as SalRow | null;
    if (!row) throw new NotFoundException('Stitch-along not found');
    return row;
  }

  private async findHosted(userId: string, id: string): Promise<SalRow> {
    const row = await this.find(id, userId);
    if (row.hostId !== userId) {
      throw new ForbiddenException('Only the host can change this stitch-along');
    }
    return row;
  }

  private async findParticipant(userId: string, id: string): Promise<SalRow> {
    const row = await this.find(id, userId);
    if (!row.participants || row.participants.length === 0) {
      throw new ForbiddenException('Join this stitch-along first');
    }
    return row;
  }
}
