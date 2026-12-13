import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import type { PaletteEntry } from '@hobbygrid/types';
import { catalogueLabel } from '@hobbygrid/types';

import type { PrismaService } from '../../prisma/prisma.service';
import { colorsFromPalette, ColorSetsService } from './color-sets.service';
import { fakeColorSetsPrisma } from './fake-color-sets-prisma.spec-helper';

const rgb = { r: 0, g: 0, b: 0 };
const lab = { l: 0, a: 0, b: 0 };
const palette: PaletteEntry[] = [
  { index: 0, symbol: 'A', color: { code: '310', name: 'Black', hex: '#000000', rgb, lab } },
  { index: 1, symbol: 'B', color: { code: 'B5200', name: 'Snow White', hex: '#ffffff', rgb, lab } },
  { index: 2, symbol: 'C', color: { hex: '#123456', rgb, label: 'My teal' } },
  { index: 3, symbol: 'D', color: { hex: '#654321', rgb } },
];

describe('ColorSetsService', () => {
  let prisma: ReturnType<typeof fakeColorSetsPrisma>;
  let service: ColorSetsService;

  beforeEach(() => {
    prisma = fakeColorSetsPrisma([
      { id: 'pat-1', name: 'Fox', type: 'diamond', palette, project: { userId: 'user-1' } },
      { id: 'pat-2', name: 'Theirs', type: 'diamond', palette, project: { userId: 'user-2' } },
      { id: 'pat-3', name: 'Blank', type: 'diamond', palette: [], project: { userId: 'user-1' } },
    ]);
    service = new ColorSetsService(prisma as unknown as PrismaService);
  });

  const create = (userId = 'user-1') =>
    service.create(userId, {
      name: 'Shelf yarn',
      colors: [
        { code: '12', name: 'Moss', hex: '#4a5d23' },
        { name: 'Snow', hex: '#FFFFFF' },
      ],
    });

  describe('CRUD', () => {
    it('creates a set (hex upper-cased, no empty codes) and lists only the owner’s sets', async () => {
      const set = await create();
      await create('user-2');
      expect(set).toMatchObject({
        userId: 'user-1',
        name: 'Shelf yarn',
        colors: [
          { code: '12', name: 'Moss', hex: '#4A5D23' },
          { name: 'Snow', hex: '#FFFFFF' },
        ],
      });
      expect(set.craftHint).toBeUndefined();
      expect((await service.findAllForUser('user-1')).map((s) => s.id)).toEqual([set.id]);
    });

    it('reads, updates and deletes for the owner', async () => {
      const set = await create();
      expect((await service.findOne('user-1', set.id)).name).toBe('Shelf yarn');
      const updated = await service.update('user-1', set.id, {
        name: 'Yarn',
        craftHint: 'cross_stitch',
        colors: [{ name: 'Only', hex: '#010203' }],
      });
      expect(updated).toMatchObject({
        name: 'Yarn',
        craftHint: 'cross_stitch',
        colors: [{ name: 'Only' }],
      });
      const cleared = await service.update('user-1', set.id, { craftHint: null });
      expect(cleared.craftHint).toBeUndefined();
      expect(cleared.name).toBe('Yarn');
      await service.remove('user-1', set.id);
      await expect(service.findOne('user-1', set.id)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses every action on someone else’s set without touching it', async () => {
      const set = await create('user-2');
      await expect(service.findOne('user-1', set.id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update('user-1', set.id, { name: 'x' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.remove('user-1', set.id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.exportCsv('user-1', set.id)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.colorSet.update).not.toHaveBeenCalled();
      expect(prisma.colorSet.delete).not.toHaveBeenCalled();
    });

    it('404s for a missing set', async () => {
      await expect(service.findOne('user-1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('import and export', () => {
    it('makes a set from pasted text', async () => {
      const { colorSet, skipped } = await service.importText('user-1', {
        name: 'Beads',
        craftHint: 'fuse_bead',
        text: 'code,name,hex\nP01,White,#F1F1F1\nP02,Black,#2B2B2D',
      });
      expect(skipped).toEqual([]);
      expect(colorSet.craftHint).toBe('fuse_bead');
      expect(colorSet.colors).toEqual([
        { code: 'P01', name: 'White', hex: '#F1F1F1' },
        { code: 'P02', name: 'Black', hex: '#2B2B2D' },
      ]);
    });

    it('prefers the uploaded file over text', async () => {
      const { colorSet } = await service.importText(
        'user-1',
        { name: 'CSV' },
        '#FF0000\n#00FF00\n',
      );
      expect(colorSet.colors.map((c) => c.hex)).toEqual(['#FF0000', '#00FF00']);
    });

    it('refuses text with bad lines, naming each line', async () => {
      const attempt = service.importText('user-1', {
        name: 'x',
        text: 'Red,#FF0000\nnope\nBlue,#00FX',
      });
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      const error = await attempt.catch((e: BadRequestException) => e.getResponse());
      expect(error).toMatchObject({
        message: '2 lines could not be read',
        errors: [{ line: 2 }, { line: 3 }],
      });
      expect(prisma.colorSet.create).not.toHaveBeenCalled();
    });

    it('with skipInvalidLines, keeps the good lines and reports the rest', async () => {
      const { colorSet, skipped } = await service.importText('user-1', {
        name: 'x',
        text: 'Red,#FF0000\nnope',
        skipInvalidLines: true,
      });
      expect(colorSet.colors).toEqual([{ name: 'Red', hex: '#FF0000' }]);
      expect(skipped.map((e) => e.line)).toEqual([2]);
    });

    it('refuses empty text and text with no colours', async () => {
      await expect(service.importText('user-1', { name: 'x', text: '  ' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.importText('user-1', { name: 'x' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        service.importText('user-1', { name: 'x', text: 'nope', skipInvalidLines: true }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('exports CSV that imports back to the same colours', async () => {
      const set = await create();
      const { csv, name } = await service.exportCsv('user-1', set.id);
      expect(name).toBe('Shelf yarn');
      expect(csv).toBe('code,name,hex\r\n12,Moss,#4A5D23\r\n,Snow,#FFFFFF\r\n');
      const { colorSet } = await service.importText('user-1', { name: 'Copy', text: csv });
      expect(colorSet.colors).toEqual(set.colors);
    });
  });

  describe('from a pattern', () => {
    it('makes a set of the colours the pattern uses', async () => {
      const set = await service.fromPattern('user-1', { patternId: 'pat-1' });
      expect(set.name).toBe('Colours from Fox');
      expect(set.craftHint).toBe('diamond');
      expect(set.colors).toEqual([
        { code: '310', name: 'Black', hex: '#000000' },
        { code: 'B5200', name: 'Snow White', hex: '#FFFFFF' },
        { name: 'My teal', hex: '#123456' },
        { name: '#654321', hex: '#654321' },
      ]);
    });

    it('uses a given name, and refuses others’ patterns, missing ones and empty palettes', async () => {
      expect(
        (await service.fromPattern('user-1', { patternId: 'pat-1', name: 'Fox set' })).name,
      ).toBe('Fox set');
      await expect(service.fromPattern('user-1', { patternId: 'pat-2' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.fromPattern('user-1', { patternId: 'nope' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.fromPattern('user-1', { patternId: 'pat-3' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('drops repeated colours and keeps codes unique', () => {
      const repeated: PaletteEntry[] = [
        ...palette,
        {
          index: 4,
          symbol: 'E',
          color: { ...(palette[0].color as object), name: 'Black' } as never,
        },
        {
          index: 5,
          symbol: 'F',
          color: { code: '310', name: 'Other', hex: '#111111', rgb, lab, brand: 'Hama' },
        },
      ];
      const colors = colorsFromPalette(repeated);
      expect(colors).toHaveLength(5);
      expect(colors[4]).toEqual({ name: 'Other', hex: '#111111' });
    });
  });

  describe('resolveForConversion', () => {
    it('gives the owner’s colours with Lab, labelled with the set', async () => {
      const set = await create();
      const colors = await service.resolveForConversion('user-1', set.id, 'fuse_bead');
      expect(colors).toHaveLength(2);
      expect(colors[0].lab.l).toBeGreaterThan(0);
      expect(catalogueLabel(colors[0])).toBe('Shelf yarn 12 — Moss');
      expect(catalogueLabel(colors[1])).toBe('Shelf yarn — Snow');
    });

    it('refuses another user’s set and a missing one', async () => {
      const set = await create('user-2');
      await expect(
        service.resolveForConversion('user-1', set.id, 'cross_stitch'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.resolveForConversion('user-1', 'missing', 'cross_stitch'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
