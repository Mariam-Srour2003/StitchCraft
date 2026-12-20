import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';

import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageAdapter } from '../storage/storage-adapter';
import { JournalService } from './journal.service';

interface Row {
  id: string;
  projectId: string;
  workedOn: Date;
  note: string;
  minutes: number | null;
  photoKey: string | null;
  createdAt: Date;
}

function setup() {
  const rows: Row[] = [];
  let n = 0;
  const files = new Map<string, Buffer>();
  const prisma = {
    project: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'proj-1' ? { userId: 'alice' } : null,
    },
    journalEntry: {
      findMany: async ({ where }: { where: { projectId: string } }) =>
        rows
          .filter((r) => r.projectId === where.projectId)
          .sort((a, b) => b.workedOn.getTime() - a.workedOn.getTime()),
      findUnique: async ({ where }: { where: { id: string } }) =>
        rows.find((r) => r.id === where.id) ?? null,
      count: async ({ where }: { where: { projectId: string } }) =>
        rows.filter((r) => r.projectId === where.projectId).length,
      create: async ({ data }: { data: Partial<Row> }) => {
        const row: Row = {
          id: `e${++n}`,
          projectId: data.projectId!,
          workedOn: data.workedOn ?? new Date('2026-12-20T10:00:00Z'),
          note: data.note ?? '',
          minutes: data.minutes ?? null,
          photoKey: null,
          createdAt: new Date('2026-12-20T10:00:00Z'),
        };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) =>
        Object.assign(
          rows.find((r) => r.id === where.id)!,
          data,
        ),
      delete: async ({ where }: { where: { id: string } }) => {
        rows.splice(
          rows.findIndex((r) => r.id === where.id),
          1,
        );
      },
    },
  };
  const storage = {
    put: jest.fn(async (key: string, data: Buffer) => {
      files.set(key, data);
      return key;
    }),
    delete: jest.fn(async (key: string) => void files.delete(key)),
    signUrl: (key: string) => ({ url: `/api/storage/${key}?sig=x`, expiresAt: new Date() }),
  };
  const service = new JournalService(
    prisma as unknown as PrismaService,
    storage as unknown as StorageAdapter,
  );
  return { service, rows, files, storage };
}

/** A 3000 x 2000 JPEG carrying EXIF with a GPS position, like a phone photo. */
async function phonePhoto(): Promise<Buffer> {
  return sharp({
    create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 40, b: 60 } },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'PhoneCo' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '33/1 53/1 0/1' },
    })
    .toBuffer();
}

describe('JournalService', () => {
  it('saves a note with time spent and totals the time', async () => {
    const { service } = setup();
    await service.create('alice', 'proj-1', { note: 'Finished the sky', minutes: 45 });
    await service.create('alice', 'proj-1', { minutes: 30, workedOn: '2026-12-19' });
    const journal = await service.list('alice', 'proj-1');
    expect(journal.totalMinutes).toBe(75);
    expect(journal.entries.map((e) => e.note)).toEqual(['Finished the sky', '']);
    expect(journal.entries[1].workedOn).toBe('2026-12-19T00:00:00.000Z');
  });

  it('stores a photo shrunk to 1600 px, as JPEG, with the camera and GPS data removed', async () => {
    const { service, files } = setup();
    const photo = await phonePhoto();
    // The upload really carries camera and GPS data...
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const entry = await service.create(
      'alice',
      'proj-1',
      { note: 'Halfway' },
      { buffer: photo, mimetype: 'image/jpeg' },
    );
    const stored = files.get(`journal/proj-1/${entry.id}.jpg`)!;
    // ...and the stored copy doesn't.
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(1600);
    expect(meta.exif).toBeUndefined();
    expect(entry.photoUrl).toContain(`journal/proj-1/${entry.id}.jpg`);
  });

  it('refuses an empty entry, a file that is not a photo, and unreadable photos', async () => {
    const { service, rows } = setup();
    await expect(service.create('alice', 'proj-1', {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        'alice',
        'proj-1',
        {},
        { buffer: Buffer.from('%PDF'), mimetype: 'application/pdf' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create('alice', 'proj-1', {}, { buffer: Buffer.from('nope'), mimetype: 'image/png' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(rows).toEqual([]);
  });

  it("keeps other people out of a project's journal", async () => {
    const { service } = setup();
    await expect(service.list('bob', 'proj-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create('bob', 'proj-1', { note: 'x' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.list('alice', 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes an entry with its photo', async () => {
    const { service, files, rows } = setup();
    const entry = await service.create(
      'alice',
      'proj-1',
      {},
      { buffer: await phonePhoto(), mimetype: 'image/jpeg' },
    );
    await service.remove('alice', 'proj-1', entry.id);
    expect(rows).toEqual([]);
    expect(files.size).toBe(0);
    await expect(service.remove('alice', 'proj-1', entry.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('drops the entry if its photo cannot be stored', async () => {
    const { service, rows, storage } = setup();
    storage.put.mockRejectedValueOnce(new Error('disk full'));
    await expect(
      service.create(
        'alice',
        'proj-1',
        { note: 'x' },
        { buffer: await phonePhoto(), mimetype: 'image/jpeg' },
      ),
    ).rejects.toThrow('disk full');
    expect(rows).toEqual([]);
  });
});
