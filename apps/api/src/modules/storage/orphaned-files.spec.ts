import { promises as fs } from 'fs';
import * as path from 'path';

import type { FakeRecords } from '../../../test/fake-stored-records';
import {
  allKeys,
  asPrismaService,
  fakePrisma,
  putAll,
  tempStorage,
} from '../../../test/fake-stored-records';
import { parseArgs } from '../../maintenance/clean-orphaned-files';
import type { LocalStorageAdapter } from './local-storage.adapter';
import { cleanOrphanedFiles } from './orphaned-files';

describe('cleanOrphanedFiles', () => {
  let storage: LocalStorageAdapter;
  let rootDir: string;
  let cleanup: () => Promise<void>;
  let records: FakeRecords;

  const now = new Date('2026-12-01T12:00:00Z');
  const longAgo = new Date('2026-11-01T12:00:00Z');

  const kept = [
    'exports/live/chart.pdf',
    'exports/live/materials.csv',
    'uploads/user-1/in-use.jpg', // pattern "live" was made from it
    'uploads/user-1/converting.jpg', // its conversion is still running
    'journal/proj-1/entry-1.jpg', // a journal entry shows it
  ];
  const orphans = [
    'exports/deleted/chart.pdf', // pattern deleted before this change
    'exports/deleted/chart.svg',
    'exports/live/chart-v0.pdf', // not a file an export writes any more
    'uploads/user-1/finished.jpg', // its pattern is gone
    'uploads/user-1/no-record.jpg', // no job at all (e.g. a crash mid-upload)
    'journal/proj-1/entry-gone.jpg', // its journal entry was deleted
  ];

  beforeEach(async () => {
    ({ storage, rootDir, cleanup } = await tempStorage());
    records = {
      projects: [{ id: 'proj-1', userId: 'user-1', sourceImageRef: null }],
      patterns: [{ id: 'live', projectId: 'proj-1', meta: { sourceConversionJobId: 'job-1' } }],
      journalEntries: [
        { id: 'entry-1', projectId: 'proj-1', photoKey: 'journal/proj-1/entry-1.jpg' },
      ],
      conversionJobs: [
        job('job-1', 'completed', 'uploads/user-1/in-use.jpg', 'live'),
        job('job-2', 'processing', 'uploads/user-1/converting.jpg', null),
        job('job-3', 'completed', 'uploads/user-1/finished.jpg', 'gone'),
      ],
    };
    await putAll(storage, [...kept, ...orphans]);
    for (const key of [...kept, ...orphans]) {
      await fs.utimes(path.join(rootDir, key), longAgo, longAgo);
    }
  });

  afterEach(() => cleanup());

  function job(
    id: string,
    status: FakeRecords['conversionJobs'][number]['status'],
    sourceImageRef: string,
    resultPatternId: string | null,
  ): FakeRecords['conversionJobs'][number] {
    return { id, userId: 'user-1', status, params: { sourceImageRef }, resultPatternId };
  }

  it('dry run (the default) reports orphans and deletes nothing', async () => {
    const logs: string[] = [];
    const result = await cleanOrphanedFiles(asPrismaService(fakePrisma(records)), storage, {
      now,
      logger: { log: (m) => logs.push(m), warn: (m) => logs.push(m) },
    });

    expect(result).toEqual({
      dryRun: true,
      scanned: kept.length + orphans.length,
      orphans: [...orphans].sort(),
      deleted: [],
      failed: [],
    });
    expect(await allKeys(storage)).toEqual([...kept, ...orphans].sort());
    expect(logs).toContain('[dry run] would delete uploads/user-1/finished.jpg');
  });

  it('with dryRun: false deletes exactly the orphans', async () => {
    const result = await cleanOrphanedFiles(asPrismaService(fakePrisma(records)), storage, {
      now,
      dryRun: false,
    });

    expect(result.deleted).toEqual([...orphans].sort());
    expect(await allKeys(storage)).toEqual([...kept].sort());
  });

  it('leaves recent files alone (an upload may not have its record yet)', async () => {
    await putAll(storage, ['uploads/user-1/just-uploaded.jpg']); // mtime: now

    const result = await cleanOrphanedFiles(asPrismaService(fakePrisma(records)), storage, {
      dryRun: false,
    });

    expect(result.orphans).not.toContain('uploads/user-1/just-uploaded.jpg');
    expect(await allKeys(storage)).toContain('uploads/user-1/just-uploaded.jpg');
  });

  it('reports files it could not delete and carries on', async () => {
    const realDelete = storage.delete.bind(storage);
    jest
      .spyOn(storage, 'delete')
      .mockImplementation((key) =>
        key === 'exports/deleted/chart.pdf' ? Promise.reject(new Error('EBUSY')) : realDelete(key),
      );

    const result = await cleanOrphanedFiles(asPrismaService(fakePrisma(records)), storage, {
      now,
      dryRun: false,
    });

    expect(result.failed).toEqual(['exports/deleted/chart.pdf']);
    expect(result.deleted).toHaveLength(orphans.length - 1);
  });

  describe('command-line arguments', () => {
    it('is a dry run unless --delete is given', () => {
      expect(parseArgs([])).toEqual({ dryRun: true, minAgeMs: 60 * 60 * 1000 });
      expect(parseArgs(['--delete', '--min-age-hours=24'])).toEqual({
        dryRun: false,
        minAgeMs: 24 * 60 * 60 * 1000,
      });
      expect(() => parseArgs(['--delet'])).toThrow(/Unknown argument/);
    });
  });
});
