import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import { BEGINNER_CRAFTS, BEGINNER_SIZES, CRAFT_PROFILES, craftProfile } from './craft-profiles';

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

  describe('beginner mode', () => {
    it('offers fuse beads, cross-stitch and diamond painting, easiest first', () => {
      expect(BEGINNER_CRAFTS).toEqual(['fuse_bead', 'cross_stitch', 'diamond']);
      expect(craftProfile('color_by_number').beginner).toBeUndefined();
    });

    it('has growing sizes, 8 to 12 colours and a 3-4 step how-to for each craft', () => {
      for (const type of BEGINNER_CRAFTS) {
        const beginner = craftProfile(type).beginner!;
        const widths = BEGINNER_SIZES.map((size) => beginner.widths[size]);
        expect([...widths].sort((a, b) => a - b)).toEqual(widths);
        expect(new Set(widths).size).toBe(3);
        expect(beginner.maxColors).toBeGreaterThanOrEqual(8);
        expect(beginner.maxColors).toBeLessThanOrEqual(12);
        expect(beginner.howTo.steps.length).toBeGreaterThanOrEqual(3);
        expect(beginner.howTo.steps.length).toBeLessThanOrEqual(4);
      }
    });

    it('fuse beads: one board, then two boards across; a grown-up irons', () => {
      const beginner = craftProfile('fuse_bead').beginner!;
      expect(beginner.widths.medium).toBe(29);
      expect(beginner.widths.large).toBe(58);
      expect(beginner.howTo.safety).toMatch(/grown-up should do the ironing/);
    });
  });
});
