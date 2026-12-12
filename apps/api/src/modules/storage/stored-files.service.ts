import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_ADAPTER, StorageAdapter } from './storage-adapter';
import { exportFolder } from './storage-keys';
import { isPhotoInUse, sourceConversionJobId } from './stored-files';

/**
 * The files that belonged to records about to be deleted. Worked out before
 * the rows go (the rows are how we find the files), acted on after.
 */
export interface StoredFilesToRemove {
  /** Folders deleted outright (each pattern's exports). */
  folders: string[];
  /** Uploaded photos, deleted only if nothing else still uses them. */
  photoKeys: string[];
}

/**
 * Deletes the stored files of deleted patterns and projects.
 *
 * Order, always: (1) `filesOf` while the rows exist, (2) delete the rows in a
 * transaction, (3) `remove` once it has committed. A storage failure in (3)
 * is logged and swallowed - the rows are already gone, and an orphaned file
 * (which `cleanOrphanedFiles` can sweep later) beats a request that fails
 * after half its work is done.
 */
@Injectable()
export class StoredFilesService {
  private readonly logger = new Logger(StoredFilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  /**
   * The files of `patterns` (owned by `userId`), plus any project-level
   * photo keys. Never throws: if the photo lookup fails, the exports are
   * still returned and the photos are left for the orphan sweep.
   */
  async filesOf(
    userId: string,
    patterns: { id: string; meta: unknown }[],
    projectPhotoKeys: (string | null | undefined)[] = [],
  ): Promise<StoredFilesToRemove> {
    const folders = patterns.map((pattern) => exportFolder(pattern.id));
    const photoKeys = new Set(
      projectPhotoKeys.filter((key): key is string => typeof key === 'string' && key !== ''),
    );

    const jobIds = [
      ...new Set(
        patterns
          .map((pattern) => sourceConversionJobId(pattern.meta))
          .filter((id): id is string => id !== null),
      ),
    ];
    if (jobIds.length > 0) {
      try {
        // Scoped to the user's own jobs: `meta` is client-editable, so a pattern
        // naming someone else's job must not get that job's photo deleted.
        const jobs: { params: unknown }[] = await this.prisma.conversionJob.findMany({
          where: { id: { in: jobIds }, userId },
          select: { params: true },
        });
        for (const job of jobs) {
          const key = (job.params as { sourceImageRef?: unknown } | null)?.sourceImageRef;
          if (typeof key === 'string' && key !== '') photoKeys.add(key);
        }
      } catch (err) {
        this.logger.error(`Could not look up source photos to delete: ${describe(err)}`);
      }
    }

    return { folders, photoKeys: [...photoKeys] };
  }

  /**
   * Deletes the files once their rows are gone. Photos still used by another
   * record are kept. Never throws: failures are logged.
   */
  async remove(files: StoredFilesToRemove): Promise<void> {
    for (const folder of files.folders) {
      try {
        await this.storage.deleteFolder(folder);
      } catch (err) {
        this.logger.error(`Could not delete stored folder ${folder}: ${describe(err)}`);
      }
    }
    for (const key of files.photoKeys) {
      try {
        if (await isPhotoInUse(this.prisma, key)) continue;
        await this.storage.delete(key);
      } catch (err) {
        this.logger.error(`Could not delete stored photo ${key}: ${describe(err)}`);
      }
    }
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
