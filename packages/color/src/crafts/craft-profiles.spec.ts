import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import { CRAFT_PROFILES, craftChoices, craftProfile } from './craft-profiles';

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
    expect(p.shopping).toEqual({
      group: 'threads',
      unit: 'skein',
      columnLabel: 'Skeins',
      countLabel: 'stitches',
    });
  });

  it('paint by number: never blends, merges paint regions, not bought by count', () => {
    const p = craftProfile('color_by_number');
    expect(p.converter).toMatchObject({ allowsDither: false, paintRegions: true });
    expect(p.shopping).toMatchObject({ group: 'paints', unit: null, columnLabel: null });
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
      instructions: { layout: 'rows', rounds: true, stitch: null },
    });
    expect(p.paletteNote).toMatch(/colour reference.*any yarn/i);
    expect(p.converter).toMatchObject({ defaultDither: 'none', placedPieceByPiece: false });
    expect(p.shopping).toEqual({
      group: 'yarns',
      unit: null,
      columnLabel: null,
      countLabel: 'stitches',
    });
  });

  it('knitting: stitches wider than tall, from a 20 sts x 28 rows per 10 cm gauge', () => {
    const p = craftProfile('knit_colorwork');
    expect(p.defaultGauge).toEqual({ stitches: 20, rows: 28 });
    expect(p.cellAspect).toBeCloseTo(1.4);
    expect(p.colorworkChecks).toEqual({ maxFloat: 5, maxColorsPerRow: 2 });
  });

  it('only knitting and crochet have gauge, instructions, notes and colourwork checks', () => {
    const yarnCrafts = [
      'knit_colorwork',
      'crochet_c2c',
      'crochet_tapestry',
      'crochet_filet',
    ] as const;
    const others = PATTERN_TYPE_VALUES.filter(
      (t) => !(yarnCrafts as readonly string[]).includes(t),
    );
    for (const type of others) {
      expect(craftProfile(type)).toMatchObject({
        cellAspect: 1,
        defaultGauge: null,
        gaugeLabels: null,
        instructions: null,
        colorworkChecks: null,
        paletteNote: null,
        family: null,
      });
      expect(craftProfile(type).converter.twoLevel).toBeNull();
    }
    for (const type of yarnCrafts) {
      expect(craftProfile(type)).toMatchObject({ sizing: 'gauge', palette: 'dmc' });
      expect(craftProfile(type).defaultGauge).not.toBeNull();
      expect(craftProfile(type).instructions).not.toBeNull();
      expect(craftProfile(type).shopping.group).toBe('yarns');
    }
    // Only knitting and tapestry crochet have non-square cells.
    expect(PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).cellAspect !== 1)).toEqual([
      'knit_colorwork',
      'crochet_tapestry',
    ]);
  });

  describe('crochet', () => {
    it('is one family with three styles, offered once on screens', () => {
      const choices = craftChoices(PATTERN_TYPE_VALUES);
      expect(choices.map((c) => c.label)).toEqual([
        'Cross-Stitch',
        'Color by Number',
        'Diamond',
        'Fuse Beads',
        'Knitting',
        'Crochet',
      ]);
      expect(choices.at(-1)).toEqual({
        id: 'crochet',
        label: 'Crochet',
        types: ['crochet_c2c', 'crochet_tapestry', 'crochet_filet'],
      });
      expect(
        ['crochet_c2c', 'crochet_tapestry', 'crochet_filet'].map(
          (t) => craftProfile(t as 'crochet_c2c').family?.styleLabel,
        ),
      ).toEqual(['Corner-to-corner', 'Tapestry', 'Filet']);
    });

    it('C2C: square tiles, diagonal instructions, no carried-yarn checks', () => {
      const p = craftProfile('crochet_c2c');
      expect(p).toMatchObject({
        cellNoun: 'Tiles',
        cellAspect: 1,
        instructions: { layout: 'diagonals', rounds: false },
        colorworkChecks: null,
        colorLimit: null,
      });
      expect(p.defaultGauge?.stitches).toBe(p.defaultGauge?.rows);
      expect(p.shopping.countLabel).toBe('tiles');
    });

    it('tapestry: single crochet rows, flat or round, colours per row but no floats', () => {
      const p = craftProfile('crochet_tapestry');
      expect(p.defaultGauge).toEqual({ stitches: 12, rows: 14 });
      expect(p.cellAspect).toBeCloseTo(14 / 12);
      expect(p.instructions).toEqual({ layout: 'rows', rounds: true, stitch: 'sc' });
      expect(p.colorworkChecks).toEqual({ maxFloat: null, maxColorsPerRow: 2 });
      expect(p.tooManyColorsAdvice).toMatch(/carr/);
      expect(p.verb).toBe('crochet');
    });

    it('filet: two levels in one thread, mesh chart and instructions', () => {
      const p = craftProfile('crochet_filet');
      expect(p).toMatchObject({
        cellNoun: 'Blocks',
        cellAspect: 1,
        colorLimit: 1,
        view: { edit: 'filet', read: 'filet' },
        instructions: { layout: 'mesh', rounds: false },
      });
      expect(p.converter).toMatchObject({ allowsDither: false, twoLevel: { threadCode: 'White' } });
      expect(p.shopping.countLabel).toBe('filled blocks');
    });
  });
});
