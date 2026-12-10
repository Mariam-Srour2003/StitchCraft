import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { findBeadCatalogue } from '@hobbygrid/color';
import { decodeGrid } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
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
    service = new ProjectsService(prisma as unknown as PrismaService);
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
