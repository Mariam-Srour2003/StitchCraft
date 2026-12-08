import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import {
  CRAFT_PROFILES,
  craftBoard,
  craftLattice,
  craftProfile,
  craftStitch,
  seedBeadCellMm,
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
    });
    expect(p.shopping.unit).toBe('pack');
  });

  it('only fuse beads draw board guides, only cross-stitch has partial stitches', () => {
    const with_ = (key: 'boardGuides' | 'partialStitches') =>
      PATTERN_TYPE_VALUES.filter((t) => craftProfile(t)[key]);
    expect(with_('boardGuides')).toEqual(['fuse_bead']);
    expect(with_('partialStitches')).toEqual(['cross_stitch']);
  });

  it('bead weaving: seed beads, DMC closest colours said honestly, sold by the gram', () => {
    const p = craftProfile('bead_weaving');
    expect(p).toMatchObject({
      label: 'Bead weaving',
      cellNoun: 'Beads',
      sizing: 'seed-bead',
      palette: 'dmc',
      boardGuides: false,
      partialStitches: false,
      view: { edit: 'seed-bead', read: 'seed-bead' },
    });
    expect(p.paletteNote).toMatch(/closest colours/i);
    expect(p.converter).toMatchObject({ placedPieceByPiece: true, paintRegions: false });
    expect(p.shopping).toEqual({
      group: 'seedBeads',
      unit: 'gram',
      columnLabel: 'Grams',
      perUnit: 200,
      spareFraction: 0.05,
    });
  });

  it('bead weaving: Delica beads are taller than wide (1.6 x 1.3 mm)', () => {
    const p = craftProfile('bead_weaving');
    expect(p.seedBead).toEqual({ name: 'Delica 11/0', widthMm: 1.3, heightMm: 1.6 });
    expect(p.cellAspect).toBeCloseTo(1.6 / 1.3);
  });

  it('only bead weaving has stitches; every other craft is square', () => {
    for (const type of PATTERN_TYPE_VALUES) {
      expect(craftProfile(type).cellAspect === 1).toBe(type !== 'bead_weaving');
      expect(craftProfile(type).stitches === undefined).toBe(type !== 'bead_weaving');
      if (type !== 'bead_weaving') {
        expect(craftLattice(type)).toEqual({ offset: 'none', cellAspect: 1 });
        expect(craftStitch(type, 'brick')).toBeNull();
        expect(seedBeadCellMm(type)).toBeNull();
      }
    }
  });

  it('peyote staggers columns with tall beads; brick staggers rows with the bead turned', () => {
    expect(craftStitch('bead_weaving')?.id).toBe('peyote');
    expect(craftLattice('bead_weaving')).toEqual({
      offset: 'columns',
      cellAspect: 1.6 / 1.3,
    });
    expect(craftLattice('bead_weaving', 'brick')).toEqual({
      offset: 'rows',
      cellAspect: 1.3 / 1.6,
    });
    expect(seedBeadCellMm('bead_weaving', 'peyote')).toEqual({ width: 1.3, height: 1.6 });
    expect(seedBeadCellMm('bead_weaving', 'brick')).toEqual({ width: 1.6, height: 1.3 });
  });

  it('fuse beads: square boards by default, hexagon and round boards on a hex lattice', () => {
    expect(craftBoard('fuse_bead')?.id).toBe('square');
    expect(craftLattice('fuse_bead')).toEqual({ offset: 'none', cellAspect: 1 });
    expect(craftLattice('fuse_bead', { boardShape: 'square' })).toEqual({
      offset: 'none',
      cellAspect: 1,
    });
    expect(craftLattice('fuse_bead', { boardShape: 'hexagon' })).toEqual({
      offset: 'rows',
      cellAspect: Math.sqrt(3) / 2,
      outline: 'hexagon',
    });
    expect(craftLattice('fuse_bead', { boardShape: 'round' }).outline).toBe('round');
    expect(craftBoard('fuse_bead', 'hexagon')?.defaultPegsAcross).toBe(31);
    // other crafts have no boards, whatever the meta says
    for (const type of PATTERN_TYPE_VALUES) {
      if (type === 'fuse_bead') continue;
      expect(craftBoard(type, 'hexagon')).toBeNull();
      expect(craftLattice(type, { boardShape: 'hexagon' }).outline).toBeUndefined();
    }
    expect(craftLattice('bead_weaving', { beadStitch: 'brick' }).offset).toBe('rows');
  });
});
