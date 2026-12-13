import { conversionCatalogue } from '../convert/build-grid';
import { DMC_COLORS } from '../dmc';
import { estimateMaterial, materialColumnLabel } from '../materials/materials';

import {
  BRICK_COLORS,
  CUBE_COLORS,
  MOSAIC_MATERIAL_OPTIONS,
  MOSAIC_MATERIALS,
  MOSAIC_PIECE_SIZES_MM,
  mosaicMaterialOf,
  mosaicSizeLabel,
  RHINESTONE_COLORS,
  STICKY_NOTE_COLORS,
} from './mosaic-materials';
import {
  mosaicPiecesWithSpare,
  mosaicSectionsNeeded,
  mosaicSettings,
  mosaicUnitsToBuy,
} from './tile-mosaic';

describe('mosaic materials (#59)', () => {
  it('offers tiles, building bricks, puzzle cubes, sticky notes and rhinestones, tiles first', () => {
    expect(MOSAIC_MATERIAL_OPTIONS.map((m) => m.id)).toEqual([
      'tile',
      'brick',
      'cube',
      'sticky-note',
      'rhinestone',
    ]);
    expect(mosaicMaterialOf(undefined).id).toBe('tile');
    expect(mosaicMaterialOf({ mosaicMaterial: 'cube' }).id).toBe('cube');
  });

  it('keeps tiles exactly as before', () => {
    expect(mosaicSettings({})).toMatchObject({
      material: 'tile',
      tileSizeMm: 20,
      groutMm: 2,
      sectionSide: 15,
    });
    expect(mosaicSettings({ tileSizeMm: 10 }).sectionSide).toBe(29);
  });

  it('bricks: 8 mm studs, no gap, sections are baseplates (32 studs unless chosen)', () => {
    const brick = mosaicSettings({ mosaicMaterial: 'brick', tileSizeMm: 20, groutMm: 2 });
    expect(brick).toMatchObject({ material: 'brick', tileSizeMm: 8, groutMm: 0, sectionSide: 32 });
    expect(mosaicSettings({ mosaicMaterial: 'brick', baseplateStuds: 16 }).sectionSide).toBe(16);
    // A 48 x 40 design needs 2 x 2 baseplates of 32.
    expect(mosaicSectionsNeeded(48, 40, brick)).toBe(4);
  });

  it('cubes: 19 mm squares, one cube per 3 x 3 section', () => {
    const cube = mosaicSettings({ mosaicMaterial: 'cube' });
    expect(cube).toMatchObject({ tileSizeMm: 19, groutMm: 0, sectionSide: 3 });
    // 30 x 21 squares = 10 x 7 cubes.
    expect(mosaicSectionsNeeded(30, 21, cube)).toBe(70);
    expect(mosaicSectionsNeeded(31, 21, cube)).toBe(77);
  });

  it('sticky notes: 76 mm, placed one by one, gap can be set', () => {
    const notes = mosaicSettings({ mosaicMaterial: 'sticky-note', groutMm: 5 });
    expect(notes).toMatchObject({ tileSizeMm: 76, groutMm: 5, sectionSide: null });
    expect(mosaicSectionsNeeded(10, 10, notes)).toBeNull();
  });

  it('works out what to buy in each material', () => {
    const tile = mosaicSettings({ tileSizeMm: 20 });
    expect(mosaicUnitsToBuy(100, tile)).toBe(1); // 110 tiles, sheets of 225
    expect(mosaicUnitsToBuy(300, tile)).toBe(2); // 330 tiles
    const brick = mosaicSettings({ mosaicMaterial: 'brick' });
    expect(mosaicPiecesWithSpare(100, brick)).toBe(105);
    expect(mosaicUnitsToBuy(100, brick)).toBe(105);
    const cube = mosaicSettings({ mosaicMaterial: 'cube' });
    expect(mosaicUnitsToBuy(27, cube)).toBe(27);
    const notes = mosaicSettings({ mosaicMaterial: 'sticky-note' });
    expect(mosaicUnitsToBuy(100, notes)).toBe(1);
    expect(mosaicUnitsToBuy(101, notes)).toBe(2);
    expect(mosaicUnitsToBuy(0, notes)).toBe(0);
  });

  it('labels the buy column by material, and estimates in its unit', () => {
    expect(materialColumnLabel('mosaic')).toBe('Tile sheets');
    expect(materialColumnLabel('mosaic', { mosaicMaterial: 'brick' })).toBe('1 x 1 plates');
    expect(materialColumnLabel('mosaic', { mosaicMaterial: 'sticky-note' })).toBe('Pads of 100');
    expect(materialColumnLabel('cross_stitch', { mosaicMaterial: 'brick' })).toBe('Skeins');
    expect(estimateMaterial('mosaic', 100, { tileSizeMm: 20 })).toEqual({
      quantity: 1,
      unit: 'sheet',
    });
    expect(estimateMaterial('mosaic', 100, { mosaicMaterial: 'brick' })).toEqual({
      quantity: 105,
      unit: 'piece',
    });
    expect(estimateMaterial('mosaic', 250, { mosaicMaterial: 'sticky-note' })).toEqual({
      quantity: 3,
      unit: 'pad',
    });
  });

  it('matches bricks, cubes and sticky notes to their own colours only; tiles to DMC', () => {
    expect(conversionCatalogue('mosaic', undefined)).toBe(DMC_COLORS);
    expect(conversionCatalogue('mosaic', undefined, undefined, 'brick')).toBe(BRICK_COLORS);
    expect(conversionCatalogue('mosaic', undefined, undefined, 'cube')).toBe(CUBE_COLORS);
    expect(conversionCatalogue('mosaic', undefined, undefined, 'sticky-note')).toBe(
      STICKY_NOTE_COLORS,
    );
    // Another craft ignores a mosaic material.
    expect(conversionCatalogue('cross_stitch', undefined, undefined, 'cube')).toBe(DMC_COLORS);
    // The user's own colour set still wins.
    const own = [BRICK_COLORS[0]];
    expect(conversionCatalogue('mosaic', undefined, own, 'cube')).toBe(own);
  });

  it('fixed colour sets have unique codes, valid colours and generic names', () => {
    for (const material of Object.values(MOSAIC_MATERIALS)) {
      if (!material.colors) continue;
      const codes = material.colors.map((c) => c.code);
      expect(new Set(codes).size).toBe(codes.length);
      for (const color of material.colors) {
        expect(color.hex).toMatch(/^#[0-9A-F]{6}$/i);
        expect(color.brand).toBeTruthy();
        expect(color.lab.l).toBeGreaterThanOrEqual(0);
      }
    }
    expect(CUBE_COLORS.map((c) => c.name)).toEqual([
      'White',
      'Yellow',
      'Red',
      'Orange',
      'Blue',
      'Green',
    ]);
  });
});

describe('rhinestones (#59)', () => {
  const settings = (meta = {}) => mosaicSettings({ mosaicMaterial: 'rhinestone', ...meta });

  it('starts at SS16 with a 1 mm gap and offers SS6 to SS20', () => {
    expect(settings()).toMatchObject({ tileSizeMm: 3.9, groutMm: 1, sectionSide: null });
    expect(settings({ tileSizeMm: 4.7 }).tileSizeMm).toBe(4.7);
    expect(settings({ tileSizeMm: 20 }).tileSizeMm).toBe(3.9);
    const spec = MOSAIC_MATERIALS.rhinestone;
    expect(spec.sizesMm.map((mm) => mosaicSizeLabel(spec, mm))).toEqual([
      '2 mm (SS6)',
      '2.8 mm (SS10)',
      '3.9 mm (SS16)',
      '4.7 mm (SS20)',
    ]);
    expect(mosaicSizeLabel(MOSAIC_MATERIALS.tile, 20)).toBe('20 mm');
  });

  it('buys whole gross (144) with 10% spare', () => {
    expect(mosaicPiecesWithSpare(131, settings())).toBe(145);
    expect(mosaicUnitsToBuy(131, settings())).toBe(2);
    expect(mosaicUnitsToBuy(130, settings())).toBe(1);
    expect(mosaicUnitsToBuy(0, settings())).toBe(0);
  });

  it('matches photos to the rhinestone colours only', () => {
    expect(conversionCatalogue('mosaic', undefined, undefined, 'rhinestone')).toEqual(
      RHINESTONE_COLORS,
    );
  });

  it('still sells sticky notes by the pad of 100', () => {
    expect(mosaicUnitsToBuy(101, mosaicSettings({ mosaicMaterial: 'sticky-note' }))).toBe(2);
  });
});

describe('MOSAIC_PIECE_SIZES_MM', () => {
  it("holds every material's piece sizes, so the API accepts bricks, cubes and notes too", () => {
    for (const material of MOSAIC_MATERIAL_OPTIONS) {
      for (const mm of material.sizesMm) expect(MOSAIC_PIECE_SIZES_MM).toContain(mm);
    }
    expect(MOSAIC_PIECE_SIZES_MM).toEqual(expect.arrayContaining([8, 19, 76, 3.9]));
  });
});
