import { BadRequestException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';

import { findBeadCatalogue } from '@hobbygrid/color';
import { decodeGrid } from '@hobbygrid/types';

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
        'journal/proj-1/entry-1.jpg',
        'journal/proj-2/entry-2.jpg',
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(async () => {
      jest.restoreAllMocks();
      await cleanup();
    });

    it("deletes the project's rows, then every pattern's files, the project photo and its journal photos", async () => {
      await projects.remove('user-1', 'proj-1');

      expect(records.projects.map((p) => p.id)).toEqual(['proj-2']);
      expect(records.patterns.map((p) => p.id)).toEqual(['pat-3']);
      // photoB is kept: pat-3 in another project was made from it.
      expect(await allKeys(storage)).toEqual([
        'exports/pat-3/chart.pdf',
        'journal/proj-2/entry-2.jpg',
        photoB,
      ]);
    });

    it('still succeeds when storage fails, leaving the files as orphans', async () => {
      jest.spyOn(storage, 'deleteFolder').mockRejectedValue(new Error('EIO'));
      jest.spyOn(storage, 'delete').mockRejectedValue(new Error('EIO'));

      await expect(projects.remove('user-1', 'proj-1')).resolves.toBeUndefined();

      expect(records.projects.map((p) => p.id)).toEqual(['proj-2']);
      expect(await allKeys(storage)).toHaveLength(8);
    });

    it('leaves every file alone when the rows cannot be deleted', async () => {
      db.project.delete.mockRejectedValueOnce(new Error('db down'));
      await expect(projects.remove('user-1', 'proj-1')).rejects.toThrow('db down');
      expect(await allKeys(storage)).toHaveLength(8);
    });
  });

  describe('createBead3d', () => {
    const spec = {
      templateId: 'box' as const,
      params: { width: 10, depth: 10, height: 10, lid: true },
    };

    /** Echoes the nested create back as a stored project, like Prisma would. */
    function echoCreate() {
      prisma.project.create.mockImplementation(async ({ data }) => ({
        id: 'p3d',
        userId: data.userId,
        name: data.name,
        sourceImageRef: null,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
        patterns: data.patterns.create.map((pattern: object, i: number) => ({
          ...pattern,
          id: `pat-${i}`,
          projectId: 'p3d',
        })),
      }));
    }

    it('creates one fuse-bead pattern per piece, sized and named with its quantity', async () => {
      echoCreate();
      const project = await service.createBead3d('user-1', {
        name: 'Gift box',
        spec,
        beadCatalogueId: 'hama-midi',
        fills: { 'wall-a': 'H05' },
      });
      expect(project.patternIds).toHaveLength(5);
      expect(project.bead3d).toEqual(spec);

      const created = prisma.project.create.mock.calls[0][0].data.patterns.create;
      expect(
        created.map((p: { name: string; width: number; height: number }) => [
          p.name,
          p.width,
          p.height,
        ]),
      ).toEqual([
        ['Base (×1)', 10, 10],
        ['Wall A (×2)', 10, 8],
        ['Wall B (×2)', 8, 8],
        ['Lid (×1)', 10, 10],
        ['Lid lip (×1)', 8, 8],
      ]);
      for (const p of created) {
        expect(p.type).toBe('fuse_bead');
        expect(p.meta).toMatchObject({
          createdFrom: 'blank',
          beadCatalogueId: 'hama-midi',
          boardPegs: 29,
          piece3d: { spec },
        });
        expect(decodeGrid(p.grid, p.width).every((row) => row.every((c) => c === 0))).toBe(true);
      }
      expect(created[1].meta.piece3d).toEqual({ spec, pieceId: 'wall-a', quantity: 2, order: 1 });
      // The picked colour for Wall A; the template's suggestion (a Hama colour) elsewhere.
      expect(created[1].palette[0].color.code).toBe('H05');
      const hama = findBeadCatalogue('hama-midi');
      expect(hama?.colors.map((c) => c.code)).toContain(created[0].palette[0].color.code);
    });

    it('leaves doorways and slots empty', async () => {
      echoCreate();
      await service.createBead3d('user-1', {
        name: 'Tree',
        spec: {
          templateId: 'ornament',
          params: { width: 5, depth: 5, height: 6, shape: 'rectangle' },
        },
      });
      const [front] = prisma.project.create.mock.calls[0][0].data.patterns.create;
      expect(Array.from(decodeGrid(front.grid, 5)[5])).toEqual([0, 0, -1, 0, 0]);
      expect(front.meta.beadCatalogueId).toBe('perler');
    });

    it('rejects a bad template, an unknown piece or a colour not in the line', async () => {
      await expect(
        service.createBead3d('user-1', {
          name: 'x',
          spec: { ...spec, params: { ...spec.params, width: 2 } },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.createBead3d('user-1', { name: 'x', spec, fills: { roof: 'P01' } }),
      ).rejects.toThrow(/no piece roof/);
      await expect(
        service.createBead3d('user-1', { name: 'x', spec, fills: { base: 'nope' } }),
      ).rejects.toThrow(/no colour nope/);
      expect(prisma.project.create).not.toHaveBeenCalled();
    });
  });
});
