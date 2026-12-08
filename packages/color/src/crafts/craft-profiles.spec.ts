import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import {
  canvasMesh,
  CRAFT_PROFILES,
  craftProfile,
  DEFAULT_COLOR_COUNT,
  defaultColorCount,
} from './craft-profiles';

describe('craft profiles', () => {
  it('has exactly one profile per pattern type, keyed by its own type', () => {
    expect(Object.keys(CRAFT_PROFILES).sort()).toEqual([...PATTERN_TYPE_VALUES].sort());
    for (const type of PATTERN_TYPE_VALUES) expect(craftProfile(type).type).toBe(type);
  });

  it('cross-stitch: thread, no blending by default, cleanup, partial stitches', () => {
    const p = craftProfile('cross_stitch');
    expect(p.cellNoun).toBe('Stitches');
    expect(p.palette).toBe('dmc');
    expect(p.view).toEqual({ edit: 'block', read: 'symbol' });
    expect(p.partialStitches).toBe(true);
    expect(p.converter).toMatchObject({ defaultDither: 'none', placedPieceByPiece: false });
    expect(p.shopping).toEqual({ group: 'threads', unit: 'skein', columnLabel: 'Skeins' });
  });

  it('paint by number: never blends, merges paint regions, not bought by count', () => {
    const p = craftProfile('color_by_number');
    expect(p.converter).toMatchObject({ allowsDither: false, paintRegions: true });
    expect(p.shopping).toEqual({ group: 'paints', unit: null, columnLabel: null });
  });

  it('diamond and fuse beads are placed piece by piece with light blending', () => {
    for (const type of ['diamond', 'fuse_bead'] as const) {
      expect(craftProfile(type).converter).toMatchObject({
        defaultDither: 'light',
        placedPieceByPiece: true,
      });
    }
    expect(craftProfile('diamond').shopping.unit).toBe('bag');
  });

  it('fuse beads: bead colours, bead sizing, board guides, packs', () => {
    const p = craftProfile('fuse_bead');
    expect(p).toMatchObject({
      cellNoun: 'Beads',
      sizing: 'bead-line',
      palette: 'beads',
      boardGuides: true,
      mirrorView: true,
    });
    expect(p.shopping.unit).toBe('pack');
  });

  it('focuses colours on faces by default for every craft but paint by number', () => {
    expect(
      PATTERN_TYPE_VALUES.filter((t) => !craftProfile(t).converter.focusFacesByDefault),
    ).toEqual(['color_by_number']);
  });

  it('only fuse beads draw board guides, only cross-stitch has partial stitches', () => {
    const with_ = (key: 'boardGuides' | 'partialStitches' | 'mirrorView') =>
      PATTERN_TYPE_VALUES.filter((t) => craftProfile(t)[key]);
    expect(with_('boardGuides')).toEqual(['fuse_bead']);
    expect(with_('partialStitches')).toEqual(['cross_stitch']);
  });

  it('only fuse beads offer the mirrored (as ironed) view', () => {
    expect(PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).mirrorView)).toEqual(['fuse_bead']);
  });

  it('knitting colourwork: DMC as a colour reference, gauge sizing, yarn with no pack estimate', () => {
    const p = craftProfile('knit_colorwork');
    expect(p).toMatchObject({
      label: 'Knitting colourwork',
      shortLabel: 'Knitting',
      cellNoun: 'Stitches',
      sizing: 'gauge',
      palette: 'dmc',
      boardGuides: false,
      partialStitches: false,
      rowInstructions: true,
    });
    expect(p.paletteNote).toMatch(/colour reference.*any yarn/i);
    expect(p.converter).toMatchObject({ defaultDither: 'none', placedPieceByPiece: false });
    expect(p.shopping).toEqual({ group: 'yarns', unit: null, columnLabel: null });
  });

  it('knitting: stitches wider than tall, from a 20 sts x 28 rows per 10 cm gauge', () => {
    const p = craftProfile('knit_colorwork');
    expect(p.defaultGauge).toEqual({ stitches: 20, rows: 28 });
    expect(p.cellAspect).toBeCloseTo(1.4);
    expect(p.colorworkChecks).toEqual({ maxFloat: 5, maxColorsPerRow: 2 });
  });

  it('only knitting has non-square cells, gauge, row instructions and colourwork checks', () => {
    const others = PATTERN_TYPE_VALUES.filter((t) => t !== 'knit_colorwork');
    for (const type of others) {
      expect(craftProfile(type)).toMatchObject({
        cellAspect: 1,
        defaultGauge: null,
        rowInstructions: false,
        colorworkChecks: null,
        paletteNote: null,
      });
    }
  });

  it('every current craft can be converted with a user colour set', () => {
    for (const type of PATTERN_TYPE_VALUES)
      expect(craftProfile(type).allowsCustomColors).toBe(true);
  });

  it('needlepoint: tent stitch on 10-18 mesh canvas, 13 by default, no blending by default', () => {
    const p = craftProfile('needlepoint');
    expect(p).toMatchObject({
      label: 'Needlepoint',
      cellNoun: 'Stitches',
      sizing: 'canvas-mesh',
      palette: 'dmc',
      view: { edit: 'block', read: 'symbol' },
      partialStitches: false,
    });
    expect(p.canvas).toEqual({ meshes: [10, 12, 13, 14, 18], defaultMesh: 13, marginInches: 2 });
    expect(p.converter).toMatchObject({ defaultDither: 'none', allowsDither: true });
    expect(p.shopping).toEqual({ group: 'canvas-yarn', unit: 'yard', columnLabel: 'Yarn (yards)' });
    expect(p.colourNote).toContain('closest stranded-cotton');
  });

  it('latch hook: knots on 3.75 or 5 mesh rug canvas, few colours, no blending, strong cleanup', () => {
    const p = craftProfile('latch_hook');
    expect(p).toMatchObject({
      label: 'Latch hook',
      cellNoun: 'Knots',
      sizing: 'canvas-mesh',
      view: { edit: 'block', read: 'pile' },
    });
    expect(p.canvas).toMatchObject({ meshes: [3.75, 5], defaultMesh: 3.75 });
    expect(p.converter).toMatchObject({
      defaultDither: 'none',
      allowsDither: false,
      placedPieceByPiece: false,
      paintRegions: false,
    });
    expect(p.converter.cleanupMinRegion).toBeGreaterThan(1);
    expect(p.shopping).toEqual({ group: 'rug-yarn', unit: 'pack', columnLabel: 'Yarn packs' });
  });

  it('starts latch hook with 8-12 colours and everything else with the usual 24', () => {
    const latch = defaultColorCount('latch_hook');
    expect(latch).toBeGreaterThanOrEqual(8);
    expect(latch).toBeLessThanOrEqual(12);
    for (const type of PATTERN_TYPE_VALUES.filter((t) => t !== 'latch_hook')) {
      expect(defaultColorCount(type)).toBe(DEFAULT_COLOR_COUNT);
    }
  });

  it('only canvas crafts have a canvas mesh, falling back to the usual one', () => {
    expect(canvasMesh('needlepoint')).toBe(13);
    expect(canvasMesh('needlepoint', 18)).toBe(18);
    expect(canvasMesh('latch_hook')).toBe(3.75);
    expect(canvasMesh('latch_hook', 0)).toBe(3.75);
    expect(canvasMesh('cross_stitch', 14)).toBeNull();
    expect(PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).sizing === 'canvas-mesh')).toEqual([
      'needlepoint',
      'latch_hook',
    ]);
  });
});
