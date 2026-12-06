import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';

import type { FakeRecords } from '../../../test/fake-stored-records';
import {
  allKeys,
  asPrismaService,
  fakePrisma,
  putAll,
  tempStorage,
} from '../../../test/fake-stored-records';
import type { PrismaService } from '../../prisma/prisma.service';
import { StoredFilesService } from '../storage/stored-files.service';
import { ProjectsService } from './projects.service';

describe('ProjectsService', () => {
  let service: ProjectsService;
  let prisma: {
    project: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  const ownedProject = {
    id: 'p1',
    userId: 'user-1',
    name: 'My pattern',
    sourceImageRef: null,
    patterns: [],
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-02'),
  };

  beforeEach(() => {
    prisma = {
      project: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new ProjectsService(
      prisma as unknown as PrismaService,
      {} as unknown as StoredFilesService, // not used outside remove (tested below)
    );
  });

  it('throws NotFoundException for a nonexistent project', async () => {
    prisma.project.findUnique.mockResolvedValueOnce(null);
    await expect(service.findOne('user-1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('throws ForbiddenException when the project belongs to another user', async () => {
    prisma.project.findUnique.mockResolvedValueOnce(ownedProject);
    await expect(service.findOne('someone-else', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns the project when owned by the requesting user', async () => {
    prisma.project.findUnique.mockResolvedValueOnce(ownedProject);
    const result = await service.findOne('user-1', 'p1');
    expect(result.id).toBe('p1');
    expect(result.patternIds).toEqual([]);
  });

  it('refuses to update a project owned by another user without ever calling update', async () => {
    prisma.project.findUnique.mockResolvedValueOnce(ownedProject);
    await expect(service.update('someone-else', 'p1', { name: 'x' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.project.update).not.toHaveBeenCalled();
  });

  it('refuses to delete a project owned by another user without ever calling delete', async () => {
    prisma.project.findUnique.mockResolvedValueOnce(ownedProject);
    await expect(service.remove('someone-else', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  describe('remove (stored files)', () => {
    const photoA = 'uploads/user-1/a-cat.jpg';
    const photoB = 'uploads/user-1/b-dog.jpg';
    const projectPhoto = 'uploads/user-1/c-cover.jpg';
    let storage: Awaited<ReturnType<typeof tempStorage>>['storage'];
    let cleanup: () => Promise<void>;
    let records: FakeRecords;
    let db: ReturnType<typeof fakePrisma>;
    let projects: ProjectsService;

    beforeEach(async () => {
      ({ storage, cleanup } = await tempStorage());
      records = {
        projects: [
          { id: 'proj-1', userId: 'user-1', sourceImageRef: projectPhoto },
          { id: 'proj-2', userId: 'user-1', sourceImageRef: null },
        ],
        patterns: [
          { id: 'pat-1', projectId: 'proj-1', meta: { sourceConversionJobId: 'job-a' } },
          { id: 'pat-2', projectId: 'proj-1', meta: { sourceConversionJobId: 'job-b' } },
          // Same photo as pat-2, in a project that is not being deleted.
          { id: 'pat-3', projectId: 'proj-2', meta: { sourceConversionJobId: 'job-b' } },
        ],
        conversionJobs: [
          {
            id: 'job-a',
            userId: 'user-1',
            status: 'completed',
            params: { sourceImageRef: photoA },
            resultPatternId: 'pat-1',
          },
          {
            id: 'job-b',
            userId: 'user-1',
            status: 'completed',
            params: { sourceImageRef: photoB },
            resultPatternId: 'pat-2',
          },
        ],
      };
      db = fakePrisma(records);
      projects = new ProjectsService(
        asPrismaService(db),
        new StoredFilesService(asPrismaService(db), storage),
      );
      await putAll(storage, [
        'exports/pat-1/chart.pdf',
        'exports/pat-2/chart.pdf',
        'exports/pat-3/chart.pdf',
        photoA,
        photoB,
        projectPhoto,
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(async () => {
      jest.restoreAllMocks();
      await cleanup();
    });

    it("deletes the project's rows, then every pattern's files and the project photo", async () => {
      await projects.remove('user-1', 'proj-1');

      expect(records.projects.map((p) => p.id)).toEqual(['proj-2']);
      expect(records.patterns.map((p) => p.id)).toEqual(['pat-3']);
      // photoB is kept: pat-3 in another project was made from it.
      expect(await allKeys(storage)).toEqual(['exports/pat-3/chart.pdf', photoB]);
    });

    it('still succeeds when storage fails, leaving the files as orphans', async () => {
      jest.spyOn(storage, 'deleteFolder').mockRejectedValue(new Error('EIO'));
      jest.spyOn(storage, 'delete').mockRejectedValue(new Error('EIO'));

      await expect(projects.remove('user-1', 'proj-1')).resolves.toBeUndefined();

      expect(records.projects.map((p) => p.id)).toEqual(['proj-2']);
      expect(await allKeys(storage)).toHaveLength(6);
    });

    it('leaves every file alone when the rows cannot be deleted', async () => {
      db.project.delete.mockRejectedValueOnce(new Error('db down'));
      await expect(projects.remove('user-1', 'proj-1')).rejects.toThrow('db down');
      expect(await allKeys(storage)).toHaveLength(6);
    });
  });
});
