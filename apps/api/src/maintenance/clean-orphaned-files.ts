/**
 * Deletes stored files (photos, exports) that no database record needs -
 * e.g. leftovers of patterns and projects deleted before deletes cleaned up
 * their files. Dry run unless `--delete` is given:
 *
 *   pnpm nx run api:clean-orphaned-files                      # list only
 *   pnpm nx run api:clean-orphaned-files --args="--delete"    # delete them
 *   ... --args="--delete --min-age-hours=24"                  # only older files
 *
 * Reads the same environment as the API (DATABASE_URL, STORAGE_LOCAL_DIR, ...,
 * from .env when run on the host). See cleanOrphanedFiles for the rules.
 */
import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';

import { cleanOrphanedFiles, DEFAULT_ORPHAN_MIN_AGE_MS } from '../modules/storage/orphaned-files';
import type { StorageAdapter } from '../modules/storage/storage-adapter';
import { STORAGE_ADAPTER } from '../modules/storage/storage-adapter';
import { StorageModule } from '../modules/storage/storage.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';

/** Just config, the database and storage: no HTTP server, no Redis queue. Built only when run. */
function storageMaintenanceModule() {
  @Module({
    imports: [
      // Same .env lookup as AppModule (run with cwd=apps/api).
      ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
      PrismaModule,
      StorageModule,
    ],
  })
  class StorageMaintenanceModule {}
  return StorageMaintenanceModule;
}

export interface CleanOrphanedFilesArgs {
  dryRun: boolean;
  minAgeMs: number;
}

export function parseArgs(argv: string[]): CleanOrphanedFilesArgs {
  let minAgeMs = DEFAULT_ORPHAN_MIN_AGE_MS;
  for (const arg of argv) {
    const match = /^--min-age-hours=(\d+(?:\.\d+)?)$/.exec(arg);
    if (match) minAgeMs = Number(match[1]) * 60 * 60 * 1000;
    else if (arg !== '--delete' && arg !== '--dry-run') throw new Error(`Unknown argument: ${arg}`);
  }
  return { dryRun: !argv.includes('--delete'), minAgeMs };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const logger = new Logger('CleanOrphanedFiles');
  const app = await NestFactory.createApplicationContext(storageMaintenanceModule(), {
    logger: ['log', 'warn', 'error'],
  });
  try {
    const result = await cleanOrphanedFiles(
      app.get(PrismaService),
      app.get<StorageAdapter>(STORAGE_ADAPTER),
      { ...args, logger },
    );
    logger.log(
      result.dryRun
        ? `Dry run: ${result.orphans.length} of ${result.scanned} files are orphaned. ` +
            'Run again with --delete to delete them.'
        : `Deleted ${result.deleted.length} of ${result.orphans.length} orphaned files ` +
            `(${result.scanned} scanned, ${result.failed.length} failed).`,
    );
    if (result.failed.length > 0) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    new Logger('CleanOrphanedFiles').error(err instanceof Error ? err.stack : String(err));
    process.exit(1);
  });
}
