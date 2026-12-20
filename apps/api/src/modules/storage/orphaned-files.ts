import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageAdapter } from './storage-adapter';
import {
  EXPORTS_FOLDER,
  exportKeys,
  JOURNAL_FOLDER,
  patternIdOfExportKey,
  UPLOADS_FOLDER,
} from './storage-keys';
import { isPhotoInUse } from './stored-files';

/** Files younger than this are skipped: an upload or export may still be writing its row. */
export const DEFAULT_ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;

export interface OrphanCleanupOptions {
  /** Only report what would be deleted. Default true: deleting has to be asked for. */
  dryRun?: boolean;
  /** Skip files modified less than this long ago (default one hour). */
  minAgeMs?: number;
  now?: Date;
  logger?: { log(message: string): void; warn(message: string): void };
}

export interface OrphanCleanupResult {
  dryRun: boolean;
  /** Files looked at (in `exports/`, `uploads/` and `journal/`). */
  scanned: number;
  /** Files no record needs (deleted unless dry run). */
  orphans: string[];
  /** Orphans actually deleted (empty on a dry run). */
  deleted: string[];
  /** Orphans whose deletion failed. */
  failed: string[];
}

/**
 * Finds stored files that no database record needs any more - e.g. photos
 * and exports of patterns deleted before deletes cleaned up after
 * themselves - and deletes them unless `dryRun`.
 *
 * - `exports/<patternId>/...`: an orphan if the pattern no longer exists, or
 *   the file is not one an export currently writes.
 * - `uploads/...`: an orphan unless `isPhotoInUse` (the same rule pattern and
 *   project deletes apply).
 * - `journal/<projectId>/...`: an orphan unless a journal entry names it.
 *
 * Other top-level folders are not touched. Run it with
 * `pnpm nx run api:clean-orphaned-files` (dry run) or
 * `pnpm nx run api:clean-orphaned-files --args=--delete`.
 */
export async function cleanOrphanedFiles(
  prisma: PrismaService,
  storage: Pick<StorageAdapter, 'list' | 'delete'>,
  options: OrphanCleanupOptions = {},
): Promise<OrphanCleanupResult> {
  const dryRun = options.dryRun ?? true;
  const minAgeMs = options.minAgeMs ?? DEFAULT_ORPHAN_MIN_AGE_MS;
  const cutoff = (options.now ?? new Date()).getTime() - minAgeMs;
  const logger = options.logger;

  const [exportFiles, uploadFiles, journalFiles] = await Promise.all([
    storage.list(EXPORTS_FOLDER),
    storage.list(UPLOADS_FOLDER),
    storage.list(JOURNAL_FOLDER),
  ]);
  const settled = (file: { lastModified: Date }) => file.lastModified.getTime() <= cutoff;

  const orphans: string[] = [];

  const oldExports = exportFiles.filter(settled);
  const patternIds = [
    ...new Set(
      oldExports.map((file) => patternIdOfExportKey(file.key)).filter((id) => id !== null),
    ),
  ] as string[];
  const livePatterns = await existingPatternIds(prisma, patternIds);
  for (const file of oldExports) {
    const patternId = patternIdOfExportKey(file.key);
    const current =
      patternId !== null &&
      livePatterns.has(patternId) &&
      Object.values(exportKeys(patternId)).includes(file.key);
    if (!current) orphans.push(file.key);
  }

  for (const file of uploadFiles.filter(settled)) {
    if (!(await isPhotoInUse(prisma, file.key))) orphans.push(file.key);
  }

  const oldJournal = journalFiles.filter(settled);
  if (oldJournal.length > 0) {
    const named: { photoKey: string | null }[] = await prisma.journalEntry.findMany({
      where: { photoKey: { in: oldJournal.map((file) => file.key) } },
      select: { photoKey: true },
    });
    const inUse = new Set(named.map((row) => row.photoKey));
    for (const file of oldJournal) if (!inUse.has(file.key)) orphans.push(file.key);
  }

  // Reported in key order, whichever folder each came from.
  orphans.sort();
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const key of orphans) {
    if (dryRun) {
      logger?.log(`[dry run] would delete ${key}`);
      continue;
    }
    try {
      await storage.delete(key);
      deleted.push(key);
      logger?.log(`deleted ${key}`);
    } catch (err) {
      failed.push(key);
      logger?.warn(`could not delete ${key}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    dryRun,
    scanned: exportFiles.length + uploadFiles.length + journalFiles.length,
    orphans,
    deleted,
    failed,
  };
}

async function existingPatternIds(prisma: PrismaService, ids: string[]): Promise<Set<string>> {
  const live = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const rows: { id: string }[] = await prisma.pattern.findMany({
      where: { id: { in: ids.slice(i, i + 500) } },
      select: { id: true },
    });
    for (const row of rows) live.add(row.id);
  }
  return live;
}
