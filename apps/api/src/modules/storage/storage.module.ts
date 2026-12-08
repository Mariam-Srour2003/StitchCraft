import { Global, Module } from '@nestjs/common';

import { LocalStorageAdapter } from './local-storage.adapter';
import { STORAGE_ADAPTER } from './storage-adapter';
import { StorageController } from './storage.controller';
import { StoredFilesService } from './stored-files.service';

/** Global like PrismaModule: STORAGE_ADAPTER is cross-cutting infrastructure every feature module may need. */
@Global()
@Module({
  controllers: [StorageController],
  providers: [
    LocalStorageAdapter,
    { provide: STORAGE_ADAPTER, useExisting: LocalStorageAdapter },
    StoredFilesService,
  ],
  exports: [STORAGE_ADAPTER, StoredFilesService],
})
export class StorageModule {}
