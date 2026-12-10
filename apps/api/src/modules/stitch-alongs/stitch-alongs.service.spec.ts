import { HttpException } from '@nestjs/common';

import type { PaletteEntry } from '@hobbygrid/types';
import { COMMENT_MAX_LENGTH, decodeGrid, encodeGrid, SAL_HOST_NAME } from '@hobbygrid/types';

import { FixedClock } from '../../common/clock/clock';
import type { PrismaService } from '../../prisma/prisma.service';
import { CommunityRateLimits } from '../community/community-rate-limits';
import { SalRateLimits } from './sal-rate-limits';
import { StitchAlongsService } from './stitch-alongs.service';

const NOW = Date.parse('2026-12-10T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const PATTERN_ID = '0b9f1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const iso = (t: number) => new Date(t).toISOString();

function colour(index: number, hex: string): PaletteEntry {
  return {
    index,
    symbol: String.fromCharCode(65 + index),
    color: { hex, rgb: { r: 0, g: 0, b: 0 } },
  };
}

/** A 2 x 6 chart: rows 0-1 red, rows 2-3 green, rows 4-5 blue. */
const PATTERN = {
  id: PATTERN_ID,
  name: 'Mystery sampler',
  type: 'cross_stitch',
  width: 2,
  height: 6,
  palette: [colour(0, '#ff0000'), colour(1, '#00ff00'), colour(2, '#0000ff')],
  grid: encodeGrid([
    [0, 0],
    [0, null],
    [1, 1],
    [1, 1],
    [2, 2],
    [2, 2],
  ]),
  ownerId: 'hana',
};

interface Part {
  id: string;
  salId: string;
  index: number;
  rowStart: number;
  rowEnd: number;
  unlocksAt: Date;
}

/**
 * Just enough of Prisma, in memory, for the stitch-along service: the
 * queries it makes, the cascades the migration declares (leaving deletes
 * progress, deleting a stitch-along deletes everything under it).
 */
function fakePrisma() {
  const users: Record<string, string> = { hana: 'Hana', ivo: 'Ivo', jun: 'Jun', kai: 'Kai' };
  const db = {
    sals: [] as {
      id: string;
      hostId: string;
      patternId: string;
      title: string;
      description: string | null;
      creditName: string | null;
      createdAt: Date;
    }[],
    parts: [] as Part[],
    participants: [] as { salId: string; userId: string; showName: boolean; joinedAt: Date }[],
    progress: [] as { partId: string; salId: string; userId: string; doneAt: Date }[],
    updates: [] as { id: string; salId: string; body: string; createdAt: Date }[],
  };
  let seq = 0;

  const salRow = (sal: (typeof db.sals)[number], where?: { userId: string }) => ({
    ...sal,
    pattern: { type: PATTERN.type, width: PATTERN.width, height: PATTERN.height },
    parts: db.parts
      .filter((p) => p.salId === sal.id)
      .sort((a, b) => a.index - b.index)
      .map(({ id, index, rowStart, rowEnd, unlocksAt }) => ({
        id,
        index,
        rowStart,
        rowEnd,
        unlocksAt,
      })),
    _count: { participants: db.participants.filter((p) => p.salId === sal.id).length },
    participants: db.participants
      .filter((p) => p.salId === sal.id && p.userId === where?.userId)
      .map(({ userId, showName }) => ({ userId, showName })),
  });

  const prisma = {
    db,
    patternReads: [] as unknown[],
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    pattern: {
      findUnique: jest.fn(({ where, select }) => {
        prisma.patternReads.push(select);
        if (where.id !== PATTERN_ID) return Promise.resolve(null);
        return Promise.resolve({ ...PATTERN, project: { userId: PATTERN.ownerId } });
      }),
      findMany: jest.fn(({ where }) =>
        Promise.resolve(where.project.userId === PATTERN.ownerId ? [PATTERN] : []),
      ),
    },
    stitchAlong: {
      findUnique: jest.fn(({ where, select }) => {
        const sal = db.sals.find((s) => s.id === where.id);
        return Promise.resolve(sal ? salRow(sal, select.participants?.where) : null);
      }),
      findMany: jest.fn(({ select }) =>
        Promise.resolve(db.sals.map((s) => salRow(s, select.participants?.where))),
      ),
      create: jest.fn(({ data }) => {
        const id = `sal-${++seq}`;
        db.sals.push({
          id,
          hostId: data.hostId,
          patternId: data.patternId,
          title: data.title,
          description: data.description,
          creditName: data.creditName,
          createdAt: new Date(NOW),
        });
        for (const part of data.parts.create)
          db.parts.push({ id: `${id}-p${part.index}`, salId: id, ...part });
        return Promise.resolve({ id });
      }),
      update: jest.fn(({ where, data }) => {
        Object.assign(
          db.sals.find((s) => s.id === where.id)!,
          data,
        );
        return Promise.resolve({});
      }),
      delete: jest.fn(({ where }) => {
        db.sals = db.sals.filter((s) => s.id !== where.id);
        db.parts = db.parts.filter((p) => p.salId !== where.id);
        db.participants = db.participants.filter((p) => p.salId !== where.id);
        db.progress = db.progress.filter((p) => p.salId !== where.id);
        db.updates = db.updates.filter((u) => u.salId !== where.id);
        return Promise.resolve({});
      }),
    },
    salPart: {
      update: jest.fn(({ where, data }) => {
        Object.assign(
          db.parts.find((p) => p.id === where.id)!,
          data,
        );
        return Promise.resolve({});
      }),
    },
    salParticipant: {
      upsert: jest.fn(({ where, create, update }) => {
        const key = where.salId_userId;
        const row = db.participants.find((p) => p.salId === key.salId && p.userId === key.userId);
        if (row) Object.assign(row, update);
        else db.participants.push({ ...create });
        return Promise.resolve({});
      }),
      update: jest.fn(({ where, data }) => {
        const key = where.salId_userId;
        Object.assign(
          db.participants.find((p) => p.salId === key.salId && p.userId === key.userId)!,
          data,
        );
        return Promise.resolve({});
      }),
      deleteMany: jest.fn(({ where }) => {
        const before = db.participants.length;
        db.participants = db.participants.filter(
          (p) => !(p.salId === where.salId && p.userId === where.userId),
        );
        // ON DELETE CASCADE from sal_participants to sal_part_progress.
        db.progress = db.progress.filter(
          (p) => !(p.salId === where.salId && p.userId === where.userId),
        );
        return Promise.resolve({ count: before - db.participants.length });
      }),
    },
    salPartProgress: {
      groupBy: jest.fn(({ where }) => {
        const counts = new Map<string, number>();
        for (const p of db.progress.filter((r) => r.salId === where.salId)) {
          counts.set(p.partId, (counts.get(p.partId) ?? 0) + 1);
        }
        return Promise.resolve([...counts].map(([partId, n]) => ({ partId, _count: { _all: n } })));
      }),
      findMany: jest.fn(({ where }) => {
        let rows = db.progress.filter((p) => p.salId === where.salId);
        if (where.userId) rows = rows.filter((p) => p.userId === where.userId);
        if (where.participant?.showName) {
          rows = rows.filter(
            (p) =>
              db.participants.find((x) => x.salId === p.salId && x.userId === p.userId)?.showName,
          );
        }
        rows.sort((a, b) => a.doneAt.getTime() - b.doneAt.getTime());
        return Promise.resolve(
          rows.map((p) => ({
            partId: p.partId,
            participant: { user: { name: users[p.userId] } },
          })),
        );
      }),
      createMany: jest.fn(({ data }) => {
        for (const row of data) {
          if (!db.progress.some((p) => p.partId === row.partId && p.userId === row.userId)) {
            db.progress.push(row);
          }
        }
        return Promise.resolve({ count: 1 });
      }),
      deleteMany: jest.fn(({ where }) => {
        db.progress = db.progress.filter(
          (p) => !(p.partId === where.partId && p.userId === where.userId),
        );
        return Promise.resolve({ count: 1 });
      }),
    },
    salHostUpdate: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve(
          db.updates
            .filter((u) => u.salId === where.salId)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        ),
      ),
      create: jest.fn(({ data }) => {
        const row = { id: `u-${++seq}`, ...data };
        db.updates.push(row);
        return Promise.resolve(row);
      }),
      deleteMany: jest.fn(({ where }) => {
        const before = db.updates.length;
        db.updates = db.updates.filter((u) => !(u.id === where.id && u.salId === where.salId));
        return Promise.resolve({ count: before - db.updates.length });
      }),
    },
  };
  return prisma;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  return (error as HttpException).getStatus();
}

describe('StitchAlongsService', () => {
  let clock: FixedClock;
  let prisma: ReturnType<typeof fakePrisma>;
  let service: StitchAlongsService;
  /** Part 1 unlocks now, part 2 in a week, part 3 in two weeks. */
  const schedule = [iso(NOW), iso(NOW + 7 * DAY), iso(NOW + 14 * DAY)];

  const host = (dates = schedule) =>
    service.create('hana', {
      patternId: PATTERN_ID,
      title: 'Winter SAL',
      description: 'Three weekly parts',
      unlockDates: dates,
    });

  beforeEach(() => {
    clock = new FixedClock(NOW);
    prisma = fakePrisma();
    service = new StitchAlongsService(
      prisma as unknown as PrismaService,
      clock,
      new SalRateLimits(clock),
      CommunityRateLimits.withClock(() => clock.now()),
    );
  });

  describe('creating', () => {
    it('splits the chart into equal row bands, one per unlock date', async () => {
      const sal = await host();
      expect(sal.parts.map((p) => [p.index, p.rowStart, p.rowEnd, p.unlocksAt])).toEqual([
        [0, 0, 2, schedule[0]],
        [1, 2, 4, schedule[1]],
        [2, 4, 6, schedule[2]],
      ]);
      expect(sal.partCount).toBe(3);
      expect(sal.startsAt).toBe(schedule[0]);
      expect(sal.endsAt).toBe(schedule[2]);
      expect(sal.nextUnlockAt).toBe(schedule[1]);
      expect(sal.role).toBe('host');
    });

    it('stores dates given with an offset as UTC', async () => {
      const sal = await host(['2026-12-10T14:00:00+02:00', '2026-12-17T14:00:00+02:00']);
      expect(sal.parts[0].unlocksAt).toBe('2026-12-10T12:00:00.000Z');
    });

    it('only from the host’s own pattern', async () => {
      expect(
        await statusOf(
          service.create('ivo', {
            patternId: PATTERN_ID,
            title: 'Mine now',
            unlockDates: schedule,
          }),
        ),
      ).toBe(403);
      expect(
        await statusOf(
          service.create('hana', {
            patternId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
            title: 'x',
            unlockDates: schedule,
          }),
        ),
      ).toBe(404);
    });

    it('refuses more parts than rows', async () => {
      const dates = Array.from({ length: 7 }, (_, i) => iso(NOW + i * DAY));
      expect(await statusOf(host(dates))).toBe(400);
    });

    it('refuses dates out of order, in the past or too far ahead', async () => {
      expect(await statusOf(host([schedule[1], schedule[0]]))).toBe(400);
      expect(await statusOf(host([iso(NOW - DAY), schedule[1]]))).toBe(400);
      expect(await statusOf(host([iso(NOW + 3 * 366 * DAY)]))).toBe(400);
      expect(prisma.stitchAlong.create).not.toHaveBeenCalled();
    });

    it('shows the host by credit name, never the account name', async () => {
      const plain = await host();
      expect(plain.hostName).toBe(SAL_HOST_NAME);
      const credited = await service.create('hana', {
        patternId: PATTERN_ID,
        title: 'Credited',
        creditName: 'Hana’s Hoops',
        unlockDates: schedule,
      });
      expect(credited.hostName).toBe('Hana’s Hoops');
    });

    it('offers only the host’s own patterns in the wizard', async () => {
      expect(await service.hostPatterns('hana')).toEqual([
        {
          patternId: PATTERN_ID,
          name: 'Mystery sampler',
          type: 'cross_stitch',
          width: 2,
          height: 6,
        },
      ]);
      expect(await service.hostPatterns('ivo')).toEqual([]);
    });
  });

  describe('part content and unlocking', () => {
    it('gives participants only unlocked parts, with only that band’s colours', async () => {
      const { id } = await host();
      const sal = await service.join('ivo', id);
      expect(sal.parts.map((p) => p.unlocked)).toEqual([true, false, false]);
      expect(sal.parts.map((p) => p.content !== null)).toEqual([true, false, false]);
      const first = sal.parts[0].content!;
      expect(first.height).toBe(2);
      expect(first.palette.map((c) => c.color.hex)).toEqual(['#ff0000']);
      expect(Array.from(decodeGrid(first.rows, 2)[1])).toEqual([0, -1]);
    });

    it('never leaks a locked part anywhere in the response', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      for (const viewer of [null, 'ivo', 'kai']) {
        const json = JSON.stringify(await service.detail(viewer, id));
        expect(json).not.toContain('#00ff00');
        expect(json).not.toContain('#0000ff');
      }
      expect(JSON.stringify(await service.list('ivo'))).not.toContain('#00ff00');
    });

    it('shows no chart at all to visitors who have not joined, and does not read it', async () => {
      const { id } = await host();
      prisma.patternReads.length = 0;
      const sal = await service.detail('kai', id);
      expect(sal.parts.every((p) => p.content === null)).toBe(true);
      expect(sal.joined).toBe(false);
      expect(prisma.patternReads).toHaveLength(0);
    });

    it('unlocks each part on its date by the server clock', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      clock.set(Date.parse(schedule[1]) - 1);
      expect((await service.detail('ivo', id)).parts[1].content).toBeNull();
      clock.set(Date.parse(schedule[1]));
      const sal = await service.detail('ivo', id);
      expect(sal.parts[1].unlocked).toBe(true);
      expect(sal.parts[1].content!.palette.map((c) => c.color.hex)).toEqual(['#00ff00']);
      expect(sal.nextUnlockAt).toBe(schedule[2]);
      clock.set(Date.parse(schedule[2]));
      expect((await service.detail('ivo', id)).nextUnlockAt).toBeNull();
    });

    it('lets the host see every part of their own pattern', async () => {
      const { id } = await host();
      const sal = await service.detail('hana', id);
      expect(sal.parts.every((p) => p.content !== null)).toBe(true);
    });
  });

  describe('editing', () => {
    it('is for the host only', async () => {
      const { id } = await host();
      expect(await statusOf(service.update('ivo', id, { title: 'Hijacked' }))).toBe(403);
      expect(await statusOf(service.remove('ivo', id))).toBe(403);
      expect(await statusOf(service.postUpdate('ivo', id, 'hi'))).toBe(403);
      await service.update('hana', id, { title: 'Renamed' });
      expect((await service.detail(null, id)).title).toBe('Renamed');
    });

    it('reschedules locked parts but keeps unlocked ones where they are', async () => {
      const { id } = await host();
      const later = [schedule[0], iso(NOW + 8 * DAY), iso(NOW + 15 * DAY)];
      const sal = await service.update('hana', id, { unlockDates: later });
      expect(sal.parts.map((p) => p.unlocksAt)).toEqual(later);
      expect(prisma.$transaction).toHaveBeenCalled();

      expect(
        await statusOf(
          service.update('hana', id, { unlockDates: [iso(NOW + DAY), later[1], later[2]] }),
        ),
      ).toBe(400);
      expect(await statusOf(service.update('hana', id, { unlockDates: [later[0]] }))).toBe(400);
    });

    it('deleting removes everything under it', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      await service.setProgress('ivo', id, 0, true);
      await service.postUpdate('hana', id, 'Welcome!');
      await service.remove('hana', id);
      expect(prisma.db).toMatchObject({ parts: [], participants: [], progress: [], updates: [] });
      expect(await statusOf(service.detail(null, id))).toBe(404);
    });
  });

  describe('participants and progress', () => {
    it('counts finishers per part and names only those who opted in', async () => {
      const { id } = await host();
      await service.join('ivo', id, true);
      await service.join('jun', id);
      await service.join('kai', id);
      await service.setProgress('ivo', id, 0, true);
      clock.advance(1000);
      await service.setProgress('jun', id, 0, true);
      const sal = await service.detail(null, id);
      expect(sal.participantCount).toBe(3);
      expect(sal.parts[0].doneCount).toBe(2);
      expect(sal.parts[0].finishedNames).toEqual(['Ivo']);
      expect(sal.parts[1].doneCount).toBe(0);
      expect(JSON.stringify(sal)).not.toContain('Jun');
      expect(JSON.stringify(sal)).not.toContain('Kai');
      expect(sal.parts[0].doneByMe).toBeNull();
    });

    it('tracks the viewer’s own ticks, idempotently, and can untick', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      await service.setProgress('ivo', id, 0, true);
      let sal = await service.setProgress('ivo', id, 0, true);
      expect(sal.parts[0]).toMatchObject({ doneByMe: true, doneCount: 1 });
      expect(sal.parts[1].doneByMe).toBe(false);
      sal = await service.setProgress('ivo', id, 0, false);
      expect(sal.parts[0]).toMatchObject({ doneByMe: false, doneCount: 0 });
    });

    it('opting in or out of showing a name takes effect at once', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      await service.setProgress('ivo', id, 0, true);
      expect((await service.detail(null, id)).parts[0].finishedNames).toEqual([]);
      const sal = await service.setShowName('ivo', id, true);
      expect(sal.showName).toBe(true);
      expect(sal.parts[0].finishedNames).toEqual(['Ivo']);
      await service.setShowName('ivo', id, false);
      expect((await service.detail(null, id)).parts[0].finishedNames).toEqual([]);
    });

    it('refuses progress on a locked part, a missing part, or from a non-participant', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      expect(await statusOf(service.setProgress('ivo', id, 1, true))).toBe(403);
      expect(await statusOf(service.setProgress('ivo', id, 9, true))).toBe(404);
      expect(await statusOf(service.setProgress('kai', id, 0, true))).toBe(403);
      expect(await statusOf(service.setShowName('kai', id, true))).toBe(403);
    });

    it('leaving deletes the participant’s data', async () => {
      const { id } = await host();
      await service.join('ivo', id, true);
      await service.setProgress('ivo', id, 0, true);
      await service.leave('ivo', id);
      expect(prisma.db.participants).toEqual([]);
      expect(prisma.db.progress).toEqual([]);
      const sal = await service.detail('ivo', id);
      expect(sal).toMatchObject({
        joined: false,
        role: null,
        participantCount: 0,
        showName: false,
      });
      expect(sal.parts[0]).toMatchObject({ doneCount: 0, finishedNames: [], content: null });
    });

    it('lets the host join their own stitch-along to tick parts off', async () => {
      const { id } = await host();
      const sal = await service.join('hana', id);
      expect(sal).toMatchObject({ role: 'host', joined: true });
      await service.setProgress('hana', id, 0, true);
      expect((await service.detail(null, id)).parts[0].doneCount).toBe(1);
    });

    it('lists the viewer’s own stitch-alongs with their role', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      expect((await service.list('ivo', 'mine')).map((s) => [s.id, s.role])).toEqual([
        [id, 'participant'],
      ]);
      expect(prisma.stitchAlong.findMany.mock.calls[0][0].where).toEqual({
        OR: [{ hostId: 'ivo' }, { participants: { some: { userId: 'ivo' } } }],
      });
      expect(await statusOf(service.list(null, 'mine'))).toBe(401);
    });
  });

  describe('public DTOs', () => {
    it('carry no user ids, pattern ids or account names', async () => {
      const { id } = await host();
      await service.join('ivo', id);
      const summary = (await service.list(null))[0];
      expect(Object.keys(summary).sort()).toEqual(
        [
          'description',
          'endsAt',
          'height',
          'hostName',
          'id',
          'participantCount',
          'partCount',
          'role',
          'startsAt',
          'title',
          'type',
          'width',
        ].sort(),
      );
      for (const json of [
        JSON.stringify(summary),
        JSON.stringify(await service.detail('ivo', id)),
      ]) {
        expect(json).not.toContain('hana');
        expect(json).not.toContain('Hana');
        expect(json).not.toContain(PATTERN_ID);
        expect(json).not.toContain('"ivo"');
      }
    });
  });

  describe('host updates', () => {
    it('are plain text with the comment rules, newest first, deletable by the host', async () => {
      const { id } = await host();
      const first = await service.postUpdate('hana', id, '  Part 1 is out!  ');
      clock.advance(1000);
      await service.postUpdate('hana', id, '<b>Part 2</b> next week');
      expect(first.body).toBe('Part 1 is out!');
      expect((await service.listUpdates(id)).map((u) => u.body)).toEqual([
        '<b>Part 2</b> next week',
        'Part 1 is out!',
      ]);
      expect(await statusOf(service.postUpdate('hana', id, '   '))).toBe(400);
      expect(
        await statusOf(service.postUpdate('hana', id, 'x'.repeat(COMMENT_MAX_LENGTH + 1))),
      ).toBe(400);
      expect(await statusOf(service.deleteUpdate('ivo', id, first.id))).toBe(403);
      await service.deleteUpdate('hana', id, first.id);
      expect(await service.listUpdates(id)).toHaveLength(1);
      expect(await statusOf(service.deleteUpdate('hana', id, first.id))).toBe(404);
    });

    it('share the per-user comment rate limit', async () => {
      const { id } = await host();
      for (let i = 0; i < 5; i++) await service.postUpdate('hana', id, `update ${i}`);
      expect(await statusOf(service.postUpdate('hana', id, 'one too many'))).toBe(429);
    });
  });
});
