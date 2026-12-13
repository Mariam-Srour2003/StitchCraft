import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import {
  canvasMesh,
  craftChoices,
  BEGINNER_CRAFTS,
  BEGINNER_SIZES,
  CRAFT_PROFILES,
  craftBoard,
  craftLattice,
  craftProfile,
  canvasMeshLabel,
  canvasSheetPlan,
  craftStitch,
  wordChartLayoutFor,
  DEFAULT_COLOR_COUNT,
  defaultColorCount,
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
    expect(p.shopping).toEqual({
      group: 'threads',
      unit: 'skein',
      columnLabel: 'Skeins',
      countLabel: 'stitches',
      buyAs: 'dmc-thread',
    });
  });

  it('paint by number: never blends, merges paint regions, not bought by count', () => {
    const p = craftProfile('color_by_number');
    expect(p.converter).toMatchObject({ allowsDither: false, paintRegions: true });
    expect(p.shopping).toMatchObject({
      group: 'paints',
      unit: null,
      columnLabel: null,
      buyAs: null,
    });
  });

  it('diamond and fuse beads are placed piece by piece with light blending', () => {
    for (const type of ['diamond', 'fuse_bead'] as const) {
      expect(craftProfile(type).converter).toMatchObject({
        defaultDither: 'light',
        placedPieceByPiece: true,
      });
    }
    expect(craftProfile('diamond').shopping).toMatchObject({ unit: 'bag', buyAs: 'dmc-drill' });
  });

  it('fuse beads: bead colours, bead sizing, board guides, packs', () => {
    const p = craftProfile('fuse_bead');
    expect(p).toMatchObject({
      cellNoun: 'Beads',
      sizing: 'bead-line',
      palette: 'beads',
      boardGuides: 'pegboard',
      mirrorView: true,
    });
    expect(p.shopping).toMatchObject({ unit: 'pack', buyAs: 'bead-line' });
  });

  it('focuses colours on faces by default for every craft but paint by number', () => {
    expect(
      PATTERN_TYPE_VALUES.filter((t) => !craftProfile(t).converter.focusFacesByDefault),
    ).toEqual(['color_by_number']);
  });

  it('fuse beads and mosaics draw board guides, only cross-stitch has partial stitches', () => {
    const with_ = (key: 'boardGuides' | 'partialStitches' | 'mirrorView') =>
      PATTERN_TYPE_VALUES.filter((t) => craftProfile(t)[key]);
    expect(with_('boardGuides')).toEqual(['fuse_bead', 'mosaic']);
    expect(craftProfile('fuse_bead').boardGuides).toBe('pegboard');
    expect(craftProfile('mosaic').boardGuides).toBe('tile-sheet');
    expect(with_('partialStitches')).toEqual(['cross_stitch']);
  });

  it('offers the mirrored view for crafts worked from the back: fuse beads and punch needle', () => {
    expect(PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).mirrorView)).toEqual([
      'fuse_bead',
      'punch_needle',
    ]);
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
      buyAs: null,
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
      // Alpha bracelets (#59): sized by knotting tension, written out knot by knot.
      'friendship_bracelet',
    ] as const;
    const others = PATTERN_TYPE_VALUES.filter(
      (t) => !(yarnCrafts as readonly string[]).includes(t),
    );
    for (const type of others) {
      expect(craftProfile(type)).toMatchObject({
        defaultGauge: null,
        gaugeLabels: null,
        instructions: null,
        colorworkChecks: null,
        family: null,
      });
      // Bead weaving (#37), mosaics and quilts (#40) note that DMC is only a reference.
      if (!['bead_weaving', 'mosaic', 'pixel_quilt'].includes(type))
        expect(craftProfile(type).paletteNote).toBeNull();
      expect(craftProfile(type).converter.twoLevel).toBeNull();
    }
    for (const type of yarnCrafts) {
      expect(craftProfile(type)).toMatchObject({ sizing: 'gauge', palette: 'dmc' });
      expect(craftProfile(type).defaultGauge).not.toBeNull();
      expect(craftProfile(type).instructions).not.toBeNull();
      expect(craftProfile(type).shopping.group).toBe('yarns');
    }
    // Only knitting, tapestry crochet, bead weaving (#37) and bracelet knots (#59) have non-square cells.
    expect(PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).cellAspect !== 1)).toEqual([
      'knit_colorwork',
      'bead_weaving',
      'crochet_tapestry',
      'friendship_bracelet',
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
        'Needlepoint',
        'Plastic Canvas',
        'Latch Hook',
        'Bead Weaving',
        'Crochet',
        'Mosaic',
        'Pixel Quilt',
        'Bracelet',
        'Punch Needle',
      ]);
      expect(choices.find((c) => c.id === 'crochet')).toEqual({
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

  it('only yarn crafts and bead weaving have non-square cells and a palette note', () => {
    const odd = [
      'knit_colorwork',
      'bead_weaving',
      'crochet_c2c',
      'crochet_tapestry',
      'crochet_filet',
      'friendship_bracelet',
    ];
    // Mosaics and quilts (#40) have square cells but a palette note.
    const noted = ['mosaic', 'pixel_quilt'];
    for (const type of PATTERN_TYPE_VALUES.filter((t) => !odd.includes(t))) {
      expect(craftProfile(type).cellAspect).toBe(1);
      if (!noted.includes(type)) expect(craftProfile(type).paletteNote).toBeNull();
    }
    // cellAspect is width / height: knit stitches are wide, seed beads tall.
    expect(craftProfile('knit_colorwork').cellAspect).toBeGreaterThan(1);
    expect(craftProfile('bead_weaving').cellAspect).toBeLessThan(1);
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
    expect(p.shopping).toEqual({
      group: 'canvas-yarn',
      unit: 'yard',
      columnLabel: 'Yarn (yards)',
      countLabel: 'stitches',
      buyAs: null,
    });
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
    expect(p.shopping).toEqual({
      group: 'rug-yarn',
      unit: 'pack',
      columnLabel: 'Yarn packs',
      countLabel: 'knots',
      buyAs: null,
    });
  });

  it('starts latch hook with 8-12 colours, mosaics and quilts with 12, the rest with 24', () => {
    const latch = defaultColorCount('latch_hook');
    expect(latch).toBeGreaterThanOrEqual(8);
    expect(latch).toBeLessThanOrEqual(12);
    // Mosaics and quilts (#40) start low too: every colour is more tiles or fabric to buy.
    expect(defaultColorCount('mosaic')).toBe(12);
    expect(defaultColorCount('pixel_quilt')).toBe(12);
    // Plastic canvas starts at 12 and bracelets at 6 (#59): each colour is another leading string.
    expect(defaultColorCount('plastic_canvas')).toBe(12);
    expect(defaultColorCount('friendship_bracelet')).toBe(6);
    expect(defaultColorCount('punch_needle')).toBe(10);
    const fewer = [
      'latch_hook',
      'mosaic',
      'pixel_quilt',
      'plastic_canvas',
      'friendship_bracelet',
      'punch_needle',
    ];
    for (const type of PATTERN_TYPE_VALUES.filter((t) => !fewer.includes(t))) {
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
      'plastic_canvas',
      'latch_hook',
      'punch_needle',
    ]);
    expect(canvasMesh('plastic_canvas')).toBe(7);
    expect(canvasMesh('punch_needle')).toBe(8);
    expect(canvasMeshLabel('punch_needle', 8)).toBe('8 stitches per inch');
    expect(canvasMeshLabel('needlepoint', 13)).toBe('13-mesh');
    expect(craftProfile('plastic_canvas').canvas?.marginInches).toBe(0);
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
      countLabel: 'beads',
      unit: 'gram',
      columnLabel: 'Grams',
      perUnit: 200,
      spareFraction: 0.05,
      buyAs: null,
    });
  });

  it('bead weaving: Delica beads are taller than wide (1.6 x 1.3 mm)', () => {
    const p = craftProfile('bead_weaving');
    expect(p.seedBead).toEqual({ name: 'Delica 11/0', widthMm: 1.3, heightMm: 1.6 });
    // Width / height, like every profile's cellAspect (the lattice turns it round).
    expect(p.cellAspect).toBeCloseTo(1.3 / 1.6);
  });

  it('only bead weaving has stitches; every other craft is unstaggered', () => {
    for (const type of PATTERN_TYPE_VALUES) {
      expect(craftProfile(type).stitches === undefined).toBe(type !== 'bead_weaving');
      if (
        type === 'knit_colorwork' ||
        type === 'crochet_tapestry' ||
        type === 'friendship_bracelet'
      ) {
        // Not staggered, but the stitches are wider than tall (height / width < 1).
        expect(craftLattice(type).offset).toBe('none');
        expect(craftLattice(type).cellAspect).toBeCloseTo(1 / craftProfile(type).cellAspect);
      } else if (type !== 'bead_weaving') {
        expect(craftProfile(type).cellAspect).toBe(1);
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

  it('mosaic: tiles, tile sizing, sheets, tile view, solid colours, 12 colours', () => {
    const p = craftProfile('mosaic');
    expect(p).toMatchObject({
      label: 'Mosaic',
      cellNoun: 'Tiles',
      sizing: 'tile-size',
      palette: 'dmc',
      view: { edit: 'tile', read: 'tile' },
      partialStitches: false,
    });
    expect(p.converter).toMatchObject({
      defaultDither: 'none',
      placedPieceByPiece: false, // cleanup on by default
      defaultColorCount: 12,
    });
    expect(p.shopping).toEqual({
      group: 'tiles',
      unit: 'sheet',
      columnLabel: 'Tile sheets',
      countLabel: 'tiles',
      buyAs: null,
    });
    expect(p.paletteNote).toMatch(/DMC.*colour reference.*tile.*own colour set/);
    expect(p.chartPages).toEqual(['sheet-map']);
  });

  it('pixel quilt: squares, quilt sizing, fabric in yards, solid colours, 12 colours', () => {
    const p = craftProfile('pixel_quilt');
    expect(p).toMatchObject({
      label: 'Pixel quilt',
      cellNoun: 'Squares',
      sizing: 'quilt-square',
      palette: 'dmc',
      boardGuides: false,
    });
    expect(p.converter).toMatchObject({
      defaultDither: 'none',
      placedPieceByPiece: false,
      defaultColorCount: 12,
    });
    expect(p.shopping).toEqual({
      group: 'fabric',
      unit: 'yard',
      columnLabel: 'Yards',
      countLabel: 'squares',
      buyAs: null,
    });
    expect(p.paletteNote).toMatch(/fabric/);
    expect(p.chartPages).toEqual(['cutting-list', 'piecing-order']);
  });

  it('existing crafts keep 24 starting colours and no palette note', () => {
    for (const type of ['cross_stitch', 'color_by_number', 'diamond', 'fuse_bead'] as const) {
      expect(craftProfile(type).converter.defaultColorCount).toBe(24);
      // paletteNote is string | null since #33.
      expect(craftProfile(type).paletteNote).toBeNull();
    }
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

  it('names each legend after what its colours are bought as', () => {
    const titles = Object.fromEntries(
      PATTERN_TYPE_VALUES.map((t) => [t, craftProfile(t).legendTitle]),
    );
    expect(titles).toEqual({
      cross_stitch: 'Floss legend',
      color_by_number: 'Paint legend',
      diamond: 'Drill legend',
      fuse_bead: 'Bead legend',
      knit_colorwork: 'Yarn legend',
      crochet_c2c: 'Yarn legend',
      crochet_tapestry: 'Yarn legend',
      crochet_filet: 'Thread legend',
      needlepoint: 'Yarn legend',
      latch_hook: 'Yarn legend',
      bead_weaving: 'Bead legend',
      mosaic: 'Tile legend',
      pixel_quilt: 'Fabric legend',
      plastic_canvas: 'Yarn legend',
      friendship_bracelet: 'Floss legend',
      punch_needle: 'Yarn legend',
    });
  });

  it('estimates hours at your pace only for crafts worked one cell at a time', () => {
    const paced = PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).paceEstimate);
    expect(paced.sort()).toEqual(
      [
        'bead_weaving',
        'crochet_c2c',
        'crochet_filet',
        'crochet_tapestry',
        'cross_stitch',
        'diamond',
        'fuse_bead',
        'knit_colorwork',
        'latch_hook',
        'needlepoint',
        'plastic_canvas',
        'friendship_bracelet',
        'punch_needle',
      ].sort(),
    );
  });
});

describe('wordChartLayoutFor', () => {
  it('reads peyote by columns, brick by rows and loom row by row', () => {
    expect(wordChartLayoutFor('bead_weaving', { beadStitch: 'peyote' })).toBe('columns');
    expect(wordChartLayoutFor('bead_weaving', { beadStitch: 'brick' })).toBe('rows');
    expect(wordChartLayoutFor('bead_weaving', { beadStitch: 'loom' })).toBe('loom');
  });

  it('gives a loom a plain, unstaggered grid', () => {
    expect(craftStitch('bead_weaving', 'loom')?.offset).toBe('none');
  });

  it('has no word chart for other crafts', () => {
    expect(wordChartLayoutFor('cross_stitch')).toBeNull();
    expect(wordChartLayoutFor('fuse_bead')).toBeNull();
  });
});

describe('canvasSheetPlan', () => {
  it('fits a small 7-mesh design on one 10.5 x 13.5 inch sheet', () => {
    expect(canvasSheetPlan('plastic_canvas', 40, 60, 7)).toEqual({
      widthIn: 10.5,
      heightIn: 13.5,
      across: 1,
      down: 1,
      total: 1,
    });
  });

  it('turns a wide design to use fewer sheets', () => {
    // 90 x 70 does not fit upright (73 holes across) but does turned.
    expect(canvasSheetPlan('plastic_canvas', 90, 70, 7)?.total).toBe(1);
  });

  it('splits a big design over several sheets', () => {
    expect(canvasSheetPlan('plastic_canvas', 150, 100, 7)?.total).toBe(4);
  });

  it('uses the smaller 14-mesh sheet', () => {
    expect(canvasSheetPlan('plastic_canvas', 10, 10, 14)?.widthIn).toBe(8.5);
  });

  it('is null for meshes without a sheet size and for other crafts', () => {
    expect(canvasSheetPlan('plastic_canvas', 10, 10, 5)).toBeNull();
    expect(canvasSheetPlan('needlepoint', 10, 10, 13)).toBeNull();
  });
});
