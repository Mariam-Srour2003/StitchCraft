import { Logger } from '@nestjs/common';

import type { FakeRecords } from '../../../test/fake-stored-records';
import {
  allKeys,
  asPrismaService,
  fakePrisma,
  putAll,
  tempStorage,
} from '../../../test/fake-stored-records';
import type { LocalStorageAdapter } from './local-storage.adapter';
import { isPhotoInUse } from './stored-files';
import { StoredFilesService } from './stored-files.service';

describe('StoredFilesService', () => {
  let storage: LocalStorageAdapter;
  let cleanup: () => Promise<void>;
  let records: FakeRecords;
  let prisma: ReturnType<typeof fakePrisma>;
  let service: StoredFilesService;

  const photo = 'uploads/user-1/abc-cat.jpg';

  beforeEach(async () => {
    ({ storage, cleanup } = await tempStorage());
    records = {
      projects: [{ id: 'proj-1', userId: 'user-1', sourceImageRef: null }],
      patterns: [
        { id: 'pat-1', projectId: 'proj-1', meta: { sourceConversionJobId: 'job-1' } },
        { id: 'pat-2', projectId: 'proj-1', meta: { createdFrom: 'blank' } },
      ],
      conversionJobs: [
        {
          id: 'job-1',
          userId: 'user-1',
          status: 'completed',
          params: { sourceImageRef: photo },
          resultPatternId: 'pat-1',
        },
      ],
    };
    prisma = fakePrisma(records);
    service = new StoredFilesService(asPrismaService(prisma), storage);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
  });

  describe('isPhotoInUse', () => {
    it('is in use while a pattern made from it exists', async () => {
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(true);
    });

    it('is in use by a duplicate that kept meta.sourceConversionJobId', async () => {
      records.patterns = [
        { id: 'pat-copy', projectId: 'proj-1', meta: { sourceConversionJobId: 'job-1' } },
      ];
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(true);
    });

    it('is in use while its conversion is still queued or processing', async () => {
      records.patterns = [];
      records.conversionJobs[0].status = 'processing';
      records.conversionJobs[0].resultPatternId = null;
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(true);
    });

    it("is in use as a project's sourceImageRef", async () => {
      records.patterns = [];
      records.conversionJobs = [];
      records.projects[0].sourceImageRef = photo;
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(true);
    });

    it('is free once the job finished and every pattern made from it is gone', async () => {
      records.patterns = [];
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(false);
      records.conversionJobs[0].status = 'failed';
      expect(await isPhotoInUse(asPrismaService(prisma), photo)).toBe(false);
    });
  });

  describe('filesOf', () => {
    it("lists each pattern's export folder and the photo it was converted from", async () => {
      const files = await service.filesOf('user-1', records.patterns, [null, 'uploads/x/p.png']);
      expect(files).toEqual({
        folders: ['exports/pat-1', 'exports/pat-2'],
        photoKeys: expect.arrayContaining(['uploads/x/p.png', photo]),
      });
      expect(files.photoKeys).toHaveLength(2);
    });

    it("never picks up another user's photo through a forged sourceConversionJobId", async () => {
      const files = await service.filesOf('intruder', [
        { id: 'pat-x', meta: { sourceConversionJobId: 'job-1' } },
      ]);
      expect(files.photoKeys).toEqual([]);
    });

    it('still returns the export folders if the photo lookup fails', async () => {
      prisma.conversionJob.findMany.mockRejectedValueOnce(new Error('db down'));
      const files = await service.filesOf('user-1', [records.patterns[0]]);
      expect(files).toEqual({ folders: ['exports/pat-1'], photoKeys: [] });
    });
  });

  describe('remove', () => {
    beforeEach(() =>
      putAll(storage, [
        'exports/pat-1/chart.pdf',
        'exports/pat-1/chart.svg',
        'exports/pat-2/chart.pdf',
        photo,
      ]),
    );

    it('deletes the folders and photos once nothing uses them', async () => {
      records.patterns = records.patterns.filter((p) => p.id !== 'pat-1');

      await service.remove({ folders: ['exports/pat-1'], photoKeys: [photo] });

      expect(await allKeys(storage)).toEqual(['exports/pat-2/chart.pdf']);
    });

    it('keeps a photo still in use', async () => {
      await service.remove({ folders: [], photoKeys: [photo] });
      expect(await allKeys(storage)).toContain(photo);
    });

    it('logs and carries on when storage fails, never throwing', async () => {
      records.patterns = [];
      jest.spyOn(storage, 'deleteFolder').mockRejectedValueOnce(new Error('disk on fire'));
      const errors = jest.spyOn(Logger.prototype, 'error');

      await expect(
        service.remove({ folders: ['exports/pat-1', 'exports/pat-2'], photoKeys: [photo] }),
      ).resolves.toBeUndefined();

      expect(errors).toHaveBeenCalledWith(expect.stringContaining('disk on fire'));
      // The failure on the first folder did not stop the rest.
      expect(await allKeys(storage)).toEqual([
        'exports/pat-1/chart.pdf',
        'exports/pat-1/chart.svg',
      ]);
    });

    it('logs and carries on when the in-use check fails (the photo is kept)', async () => {
      prisma.project.count.mockRejectedValueOnce(new Error('db down'));
      await expect(service.remove({ folders: [], photoKeys: [photo] })).resolves.toBeUndefined();
      expect(await allKeys(storage)).toContain(photo);
    });
  });
});
