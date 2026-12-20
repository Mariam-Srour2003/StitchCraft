import { BadRequestException } from '@nestjs/common';

import { STASH_LIMITS } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import type { StashEntryDto } from './dto/stash-entry.dto';
import { StashService } from './stash.service';

interface Row {
  userId: string;
  kind: string;
  key: string;
  label: string;
  hex: string;
  quantity: number;
  unit: string | null;
}

/** Just enough of Prisma's stashEntry API, in memory. */
function fakePrisma() {
  const rows: Row[] = [];
  const match = (where: Partial<Row>) => (r: Row) =>
    Object.entries(where).every(([k, v]) => r[k as keyof Row] === v);
  const stashEntry = {
    findMany: async ({ where }: { where: Partial<Row> }) =>
      rows
        .filter(match(where))
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.key.localeCompare(b.key)),
    findUnique: async ({ where }: { where: { userId_kind_key: Partial<Row> } }) =>
      rows.find(match(where.userId_kind_key)) ?? null,
    count: async ({ where }: { where: Partial<Row> }) => rows.filter(match(where)).length,
    deleteMany: async ({ where }: { where: Partial<Row> }) => {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (match(where)(rows[i])) rows.splice(i, 1);
      return { count: before - rows.length };
    },
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { userId_kind_key: Partial<Row> };
      create: Row;
      update: Partial<Row>;
    }) => {
      const found = rows.find(match(where.userId_kind_key));
      if (found) return Object.assign(found, update);
      const row = { unit: null, ...create };
      rows.push(row);
      return row;
    },
  };
  return {
    rows,
    prisma: {
      stashEntry,
      $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
    } as unknown as PrismaService,
  };
}

const floss = (key: string, quantity: number): StashEntryDto => ({
  kind: 'thread',
  key,
  label: `${key} thread`,
  hex: '#112233',
  quantity,
});

describe('StashService', () => {
  let service: StashService;
  let rows: Row[];

  beforeEach(() => {
    const fake = fakePrisma();
    rows = fake.rows;
    service = new StashService(fake.prisma);
  });

  it('saves, updates and lists entries per user, rounding to half units', async () => {
    await service.upsert('u1', floss('310', 2.3));
    await service.upsert('u1', { ...floss('H18', 1), kind: 'bead', label: 'Hama H18' });
    await service.upsert('u2', floss('310', 5));
    await service.upsert('u1', floss('310', 3));

    expect(await service.list('u1')).toEqual([
      { kind: 'bead', key: 'H18', label: 'Hama H18', hex: '#112233', quantity: 1, unit: null },
      { kind: 'thread', key: '310', label: '310 thread', hex: '#112233', quantity: 3, unit: null },
    ]);
    expect((await service.list('u2'))[0].quantity).toBe(5);
  });

  it('removes an entry when its quantity is set to 0', async () => {
    await service.upsert('u1', floss('310', 2));
    expect(await service.upsert('u1', floss('310', 0))).toBeNull();
    expect(await service.list('u1')).toEqual([]);
  });

  it('merges by adding quantities, combining repeats in one request', async () => {
    await service.upsert('u1', floss('310', 1));
    const merged = await service.merge('u1', {
      entries: [floss('310', 2), floss('321', 1), floss('321', 0.5)],
    });
    expect(merged.map((e) => [e.key, e.quantity])).toEqual([
      ['310', 3],
      ['321', 1.5],
    ]);
  });

  it('removes one entry or clears the whole stash, only for that user', async () => {
    await service.upsert('u1', floss('310', 1));
    await service.upsert('u1', floss('321', 1));
    await service.upsert('u2', floss('310', 1));
    await service.remove('u1', { kind: 'thread', key: '310' });
    expect((await service.list('u1')).map((e) => e.key)).toEqual(['321']);
    await service.clear('u1');
    expect(await service.list('u1')).toEqual([]);
    expect(await service.list('u2')).toHaveLength(1);
  });

  it('refuses to grow a stash past its limit', async () => {
    for (let i = 0; i < STASH_LIMITS.entries; i++) {
      rows.push({
        userId: 'u1',
        kind: 'thread',
        key: `k${i}`,
        label: 'x',
        hex: '#000000',
        quantity: 1,
        unit: null,
      });
    }
    await expect(service.upsert('u1', floss('new', 1))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.merge('u1', { entries: [floss('new', 1)] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // Updating an existing item is still fine.
    await expect(service.upsert('u1', floss('k1', 4))).resolves.toMatchObject({ quantity: 4 });
  });
});
