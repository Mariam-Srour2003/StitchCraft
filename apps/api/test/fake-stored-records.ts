import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { ConfigService } from '@nestjs/config';

import type { PrismaService } from '../src/prisma/prisma.service';
import { LocalStorageAdapter } from '../src/modules/storage/local-storage.adapter';

/**
 * A tiny in-memory stand-in for the Prisma calls that pattern/project deletes
 * and the orphan sweep make, so tests can check real outcomes (which files
 * are left) rather than which mocks were called. It understands only the
 * `where` shapes those code paths use and throws on anything else, so a
 * query change cannot silently match everything.
 */
export interface FakeRecords {
  projects: { id: string; userId: string; sourceImageRef: string | null }[];
  patterns: { id: string; projectId: string; meta: Record<string, unknown> }[];
  conversionJobs: {
    id: string;
    userId: string;
    status: 'queued' | 'processing' | 'completed' | 'failed';
    params: Record<string, unknown>;
    resultPatternId: string | null;
  }[];
  /** Project journal entries; optional so older specs needn't list them. */
  journalEntries?: { id: string; projectId: string; photoKey: string | null }[];
}

type Row = Record<string, unknown>;

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([field, cond]) => {
    if (field === 'OR') return (cond as Row[]).some((alt) => matches(row, alt));
    const value = row[field];
    if (cond !== null && typeof cond === 'object') {
      const c = cond as Row;
      if ('path' in c && 'equals' in c) {
        let at: unknown = value;
        for (const step of c['path'] as string[]) at = (at as Row | null)?.[step];
        return at === c['equals'];
      }
      if ('in' in c) return (c['in'] as unknown[]).includes(value);
      throw new Error(`fake prisma: unsupported filter on ${field}: ${JSON.stringify(cond)}`);
    }
    return value === cond;
  });
}

function pick(row: Row, select?: Record<string, boolean>): Row {
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
}

export function fakePrisma(records: FakeRecords) {
  const table = <T extends Row>(rows: () => T[], remove: (id: string) => void) => ({
    count: jest.fn(
      async ({ where }: { where: Row }) => rows().filter((row) => matches(row, where)).length,
    ),
    findMany: jest.fn(async ({ where, select }: { where: Row; select?: Record<string, boolean> }) =>
      rows()
        .filter((row) => matches(row, where))
        .map((row) => pick(row, select)),
    ),
    findUnique: jest.fn(
      async ({ where, include }: { where: { id: string }; include?: Record<string, boolean> }) => {
        const row = rows().find((r) => r.id === where.id);
        if (!row) return null;
        const result: Row = { ...row };
        if (include?.['project']) {
          result['project'] = records.projects.find((p) => p.id === row['projectId']) ?? null;
        }
        if (include?.['patterns']) {
          result['patterns'] = records.patterns.filter((p) => p.projectId === row.id);
        }
        return result;
      },
    ),
    delete: jest.fn(async ({ where }: { where: { id: string } }) => {
      const row = rows().find((r) => r.id === where.id);
      if (!row) throw new Error(`fake prisma: no row ${where.id}`);
      remove(where.id);
      return row;
    }),
  });

  const prisma = {
    project: table(
      () => records.projects,
      (id) => {
        records.projects = records.projects.filter((p) => p.id !== id);
        // ON DELETE CASCADE, as in schema.prisma.
        records.patterns = records.patterns.filter((p) => p.projectId !== id);
        records.journalEntries = (records.journalEntries ?? []).filter((e) => e.projectId !== id);
      },
    ),
    journalEntry: table(
      () => records.journalEntries ?? [],
      (id) => {
        records.journalEntries = (records.journalEntries ?? []).filter((e) => e.id !== id);
      },
    ),
    pattern: table(
      () => records.patterns,
      (id) => {
        records.patterns = records.patterns.filter((p) => p.id !== id);
      },
    ),
    conversionJob: table(
      () => records.conversionJobs,
      (id) => {
        records.conversionJobs = records.conversionJobs.filter((j) => j.id !== id);
      },
    ),
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return prisma;
}

export function asPrismaService(prisma: ReturnType<typeof fakePrisma>): PrismaService {
  return prisma as unknown as PrismaService;
}

/** A LocalStorageAdapter on a fresh temp directory. Call `cleanup` in afterEach. */
export async function tempStorage(): Promise<{
  storage: LocalStorageAdapter;
  rootDir: string;
  cleanup: () => Promise<void>;
}> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hobbygrid-files-'));
  const rootDir = path.join(tmp, 'root');
  await fs.mkdir(rootDir);
  const values: Record<string, string> = {
    STORAGE_LOCAL_DIR: rootDir,
    STORAGE_URL_SECRET: 'test-secret',
  };
  const storage = new LocalStorageAdapter({
    get: (key: string) => values[key],
  } as unknown as ConfigService);
  return {
    storage,
    rootDir,
    cleanup: () => fs.rm(tmp, { recursive: true, force: true }),
  };
}

/** Writes each key with a tiny body. */
export async function putAll(storage: LocalStorageAdapter, keys: string[]): Promise<void> {
  for (const key of keys) await storage.put(key, Buffer.from(key));
}

/** Every key under the storage root, sorted. */
export async function allKeys(storage: LocalStorageAdapter): Promise<string[]> {
  const folders = await Promise.all(
    ['exports', 'uploads', 'journal'].map((folder) => storage.list(folder)),
  );
  return folders
    .flat()
    .map((file) => file.key)
    .sort();
}
