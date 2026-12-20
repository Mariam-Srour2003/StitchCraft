import {
  boardSideFor,
  boardShapeOptions,
  isShapedBoard,
  patternBoardShape,
  shapedBoardSize,
  boldLineInterval,
  canvasMeshOptions,
  cellAspectFor,
  cellNoun,
  colorLimit,
  colorworkChecks,
  countsConfetti,
  CRAFT_CHOICES,
  craftChoiceFor,
  defaultRenderMode,
  gaugeFor,
  gaugeLabels,
  groutMmFor,
  hasMirrorView,
  hasRowInstructions,
  instructionsSpec,
  isStaggered,
  paletteNote,
  PATTERN_TYPE_LABELS,
  patternLattice,
  patternStitch,
  physicalUnit,
  printsBoardPages,
  offersFusedView,
  renderModesFor,
  rowsForWidth,
  sizingMeta,
  stitchOptions,
  styleLabel,
  tileStyleFor,
  widthForRows,
  worksInRounds,
} from './pattern-rules';

const defaults = { fabricCount: 14, drillSizeMm: 2.8 };

describe('pattern rules', () => {
  it('picks the default view per type and purpose', () => {
    expect(defaultRenderMode('cross_stitch', 'edit')).toBe('block');
    expect(defaultRenderMode('cross_stitch', 'read')).toBe('symbol');
    expect(defaultRenderMode('diamond', 'edit')).toBe('diamond');
    expect(defaultRenderMode('color_by_number', 'read')).toBe('paint-by-number');
    expect(defaultRenderMode('fuse_bead', 'edit')).toBe('bead');
  });

  it('measures diamond in drill size and everything else in fabric count', () => {
    expect(physicalUnit('diamond', {}, defaults)).toBe(2.8);
    expect(physicalUnit('diamond', { drillSizeMm: 2.5 }, defaults)).toBe(2.5);
    expect(physicalUnit('cross_stitch', { fabricCount: 18 }, defaults)).toBe(18);
    expect(physicalUnit('color_by_number', {}, defaults)).toBe(14);
  });

  it('measures fuse beads by the bead line, Perler when unnamed', () => {
    expect(physicalUnit('fuse_bead', { beadCatalogueId: 'hama-mini' }, defaults)).toBe(2.5);
    expect(physicalUnit('fuse_bead', {}, defaults)).toBe(5);
  });

  it('gives new patterns only the sizing field that applies', () => {
    expect(sizingMeta('diamond', defaults)).toEqual({ drillSizeMm: 2.8 });
    expect(sizingMeta('cross_stitch', defaults)).toEqual({ fabricCount: 14 });
    expect(sizingMeta('fuse_bead', defaults, { beadCatalogueId: 'artkal-c' })).toEqual({
      beadCatalogueId: 'artkal-c',
      boardPegs: 57,
    });
    expect(
      sizingMeta('fuse_bead', defaults, { beadCatalogueId: 'hama-midi', boardPegs: 14 }),
    ).toEqual({ beadCatalogueId: 'hama-midi', boardPegs: 14 });
  });

  it('draws bold guides at each pegboard edge for beads, every 10 cells otherwise', () => {
    expect(boldLineInterval('fuse_bead', { beadCatalogueId: 'perler' })).toBe(29);
    expect(boldLineInterval('fuse_bead', { boardPegs: 14 })).toBe(14);
    expect(boldLineInterval('cross_stitch', {})).toBe(10);
  });

  it('names cells per craft', () => {
    expect(cellNoun('diamond')).toBe('Drills');
    expect(cellNoun('cross_stitch')).toBe('Stitches');
    expect(cellNoun('fuse_bead')).toBe('Beads');
  });

  it('offers the mirrored (as ironed) view only for fuse beads', () => {
    expect(hasMirrorView('fuse_bead')).toBe(true);
    for (const type of ['cross_stitch', 'diamond', 'color_by_number'] as const) {
      expect(hasMirrorView(type)).toBe(false);
    }
  });

  it('counts confetti only for crafts that are not placed piece by piece', () => {
    expect(countsConfetti('cross_stitch')).toBe(true);
    expect(countsConfetti('color_by_number')).toBe(true);
    expect(countsConfetti('diamond')).toBe(false);
    expect(countsConfetti('fuse_bead')).toBe(false);
  });

  it('knitting: sized by gauge, its own or the 20 x 28 default', () => {
    expect(gaugeFor('knit_colorwork', {})).toEqual({ stitches: 20, rows: 28 });
    expect(gaugeFor('knit_colorwork', { stitchGauge: 24, rowGauge: 32 })).toEqual({
      stitches: 24,
      rows: 32,
    });
    // Nonsense values fall back to the default rather than dividing by zero.
    expect(gaugeFor('knit_colorwork', { stitchGauge: 0, rowGauge: -3 })).toEqual({
      stitches: 20,
      rows: 28,
    });
    expect(gaugeFor('cross_stitch', { stitchGauge: 20 })).toBeNull();
    expect(physicalUnit('knit_colorwork', { stitchGauge: 22 }, defaults)).toBe(22);
  });

  it('cell aspect: rows over stitches for knitting, square for everything else', () => {
    expect(cellAspectFor('knit_colorwork', {})).toBeCloseTo(1.4);
    expect(cellAspectFor('knit_colorwork', { stitchGauge: 22, rowGauge: 33 })).toBeCloseTo(1.5);
    for (const type of ['cross_stitch', 'diamond', 'fuse_bead', 'color_by_number'] as const) {
      expect(cellAspectFor(type, { stitchGauge: 20, rowGauge: 28 })).toBe(1);
    }
  });

  it('new knitting patterns carry their gauge and method, flat by default', () => {
    expect(sizingMeta('knit_colorwork', defaults)).toEqual({
      stitchGauge: 20,
      rowGauge: 28,
      knitMethod: 'flat',
    });
    expect(
      sizingMeta('knit_colorwork', defaults, undefined, {
        stitchGauge: 18,
        rowGauge: 24,
        knitMethod: 'round',
      }),
    ).toEqual({ stitchGauge: 18, rowGauge: 24, knitMethod: 'round' });
  });

  it('sizes a photo so the knit is not stretched: rows = height in cm x rows per 10 cm / 10', () => {
    // A square photo 40 stitches wide at 20 sts/10 cm is 20 cm wide, so 20 cm
    // tall: 20 cm x 28 rows / 10 cm = 56 rows.
    expect(rowsForWidth(40, 1, 28 / 20)).toBeCloseTo(56);
    // Landscape 2:1 photo: 10 cm tall -> 28 rows.
    expect(rowsForWidth(40, 2, 28 / 20)).toBeCloseTo(28);
    expect(widthForRows(56, 1, 28 / 20)).toBeCloseTo(40);
    // Square cells: plain photo proportions.
    expect(rowsForWidth(60, 1.5, 1)).toBe(40);
  });

  it('only knitting has row instructions, colourwork checks and a palette note', () => {
    expect(hasRowInstructions('knit_colorwork')).toBe(true);
    expect(hasRowInstructions('cross_stitch')).toBe(false);
    expect(colorworkChecks('knit_colorwork')).toEqual({ maxFloat: 5, maxColorsPerRow: 2 });
    expect(colorworkChecks('fuse_bead')).toBeNull();
    expect(paletteNote('knit_colorwork')).toMatch(/colour reference/);
    expect(paletteNote('diamond')).toBeNull();
    expect(defaultRenderMode('knit_colorwork', 'edit')).toBe('block');
    expect(cellNoun('knit_colorwork')).toBe('Stitches');
  });

  it("sizes canvas crafts by canvas mesh, falling back to the craft's usual mesh", () => {
    expect(physicalUnit('needlepoint', {}, defaults)).toBe(13);
    expect(physicalUnit('needlepoint', { meshCount: 18 }, defaults)).toBe(18);
    expect(physicalUnit('latch_hook', {}, defaults)).toBe(3.75);
    expect(physicalUnit('latch_hook', { meshCount: 5, fabricCount: 14 }, defaults)).toBe(5);
    expect(sizingMeta('needlepoint', defaults)).toEqual({ meshCount: 13 });
    expect(sizingMeta('latch_hook', defaults, { meshCount: 5 })).toEqual({ meshCount: 5 });
  });

  it('offers the meshes each canvas craft is sold in', () => {
    expect(canvasMeshOptions('needlepoint')).toEqual([10, 12, 13, 14, 18]);
    expect(canvasMeshOptions('latch_hook')).toEqual([3.75, 5]);
    expect(canvasMeshOptions('cross_stitch')).toEqual([]);
  });

  it('edits canvas crafts in blocks; reads needlepoint as symbols and latch hook as pile', () => {
    expect(defaultRenderMode('needlepoint', 'edit')).toBe('block');
    expect(defaultRenderMode('needlepoint', 'read')).toBe('symbol');
    expect(defaultRenderMode('latch_hook', 'edit')).toBe('block');
    expect(defaultRenderMode('latch_hook', 'read')).toBe('pile');
    expect(cellNoun('needlepoint')).toBe('Stitches');
    expect(cellNoun('latch_hook')).toBe('Knots');
  });
});

describe('printsBoardPages', () => {
  it('is true only for crafts built on pegboards', () => {
    expect(printsBoardPages('fuse_bead')).toBe(true);
    expect(printsBoardPages('cross_stitch')).toBe(false);
    expect(printsBoardPages('diamond')).toBe(false);
    expect(printsBoardPages('color_by_number')).toBe(false);
  });

  it('is false for a single hexagon or round pegboard (#42)', () => {
    expect(printsBoardPages('fuse_bead', { boardShape: 'square' })).toBe(true);
    expect(printsBoardPages('fuse_bead', { boardShape: 'hexagon' })).toBe(false);
    expect(printsBoardPages('fuse_bead', { boardShape: 'round' })).toBe(false);
  });

  describe('bead weaving', () => {
    it('opens as seed beads, counts beads, guides every 10', () => {
      expect(defaultRenderMode('bead_weaving', 'edit')).toBe('seed-bead');
      expect(defaultRenderMode('bead_weaving', 'read')).toBe('seed-bead');
      expect(cellNoun('bead_weaving')).toBe('Beads');
      expect(boldLineInterval('bead_weaving', {})).toBe(10);
    });

    it('offers peyote, brick and loom, peyote by default, stored in meta', () => {
      expect(stitchOptions('bead_weaving')).toEqual([
        { value: 'peyote', label: 'Peyote' },
        { value: 'brick', label: 'Brick' },
        { value: 'loom', label: 'Loom' },
      ]);
      expect(stitchOptions('cross_stitch')).toEqual([]);
      expect(patternStitch('bead_weaving', {})).toBe('peyote');
      expect(patternStitch('cross_stitch', { beadStitch: 'brick' })).toBeNull();
      expect(sizingMeta('bead_weaving', defaults, { beadStitch: 'brick' })).toEqual({
        beadStitch: 'brick',
      });
      expect(sizingMeta('bead_weaving', defaults)).toEqual({ beadStitch: 'peyote' });
    });

    it('lays beads out staggered; every other craft stays square', () => {
      expect(patternLattice('bead_weaving', { beadStitch: 'brick' }).offset).toBe('rows');
      expect(isStaggered('bead_weaving')).toBe(true);
      expect(isStaggered('fuse_bead')).toBe(false);
      expect(renderModesFor('bead_weaving')).toEqual(['seed-bead', 'symbol', 'number']);
      expect(renderModesFor('cross_stitch')).toBeNull();
    });

    it('sizes by the bead width as charted (brick turns the bead)', () => {
      expect(physicalUnit('bead_weaving', {}, defaults)).toBe(1.3);
      expect(physicalUnit('bead_weaving', { beadStitch: 'brick' }, defaults)).toBe(1.6);
    });

    it('says the palette is closest colours', () => {
      expect(paletteNote('bead_weaving')).toMatch(/closest colours/i);
      expect(paletteNote('cross_stitch')).toBeNull();
    });
  });

  describe('crochet', () => {
    it('is one craft choice with three styles', () => {
      expect(CRAFT_CHOICES.filter((c) => c.label === 'Crochet')).toHaveLength(1);
      expect(craftChoiceFor('crochet_filet').types).toEqual([
        'crochet_c2c',
        'crochet_tapestry',
        'crochet_filet',
      ]);
      expect(craftChoiceFor('knit_colorwork').types).toEqual(['knit_colorwork']);
      expect(styleLabel('crochet_tapestry')).toBe('Tapestry');
      expect(styleLabel('cross_stitch')).toBeNull();
    });

    it('gauge: C2C tiles and filet blocks square, tapestry from 12 sc x 14 rows', () => {
      expect(gaugeFor('crochet_c2c', {})).toEqual({ stitches: 5.5, rows: 5.5 });
      // Square tiles even if the swatch measures differently across and up.
      expect(cellAspectFor('crochet_c2c', { stitchGauge: 5, rowGauge: 6 })).toBe(1);
      expect(cellAspectFor('crochet_filet', { stitchGauge: 10, rowGauge: 12 })).toBe(1);
      expect(cellAspectFor('crochet_tapestry', {})).toBeCloseTo(14 / 12);
      expect(cellAspectFor('crochet_tapestry', { stitchGauge: 14, rowGauge: 14 })).toBe(1);
      expect(gaugeLabels('crochet_c2c')?.stitches).toBe('Tiles across per 10 cm');
      expect(gaugeLabels('cross_stitch')).toBeNull();
    });

    it('only knitting and tapestry crochet can be worked in the round', () => {
      expect(worksInRounds('knit_colorwork')).toBe(true);
      expect(worksInRounds('crochet_tapestry')).toBe(true);
      expect(worksInRounds('crochet_c2c')).toBe(false);
      expect(worksInRounds('crochet_filet')).toBe(false);
      expect(sizingMeta('crochet_c2c', defaults, undefined, { knitMethod: 'round' })).toEqual({
        stitchGauge: 5.5,
        rowGauge: 5.5,
        knitMethod: 'flat',
      });
      expect(sizingMeta('crochet_tapestry', defaults, undefined, { knitMethod: 'round' })).toEqual({
        stitchGauge: 12,
        rowGauge: 14,
        knitMethod: 'round',
      });
    });

    it('instructions, checks, colour limit and views per style', () => {
      expect(instructionsSpec('crochet_c2c')?.layout).toBe('diagonals');
      expect(instructionsSpec('crochet_filet')?.layout).toBe('mesh');
      expect(hasRowInstructions('crochet_tapestry')).toBe(true);
      expect(colorworkChecks('crochet_tapestry')).toEqual({ maxFloat: null, maxColorsPerRow: 2 });
      expect(colorworkChecks('crochet_c2c')).toBeNull();
      expect(colorLimit('crochet_filet')).toBe(1);
      expect(colorLimit('crochet_c2c')).toBeNull();
      expect(defaultRenderMode('crochet_filet', 'read')).toBe('filet');
      expect(cellNoun('crochet_c2c')).toBe('Tiles');
      expect(cellNoun('crochet_filet')).toBe('Blocks');
      expect(physicalUnit('crochet_tapestry', {}, defaults)).toBe(12);
    });
  });

  it('labels the new crafts "Mosaic" and "Pixel quilt", with their own cell names', () => {
    expect(PATTERN_TYPE_LABELS.mosaic).toBe('Mosaic');
    expect(PATTERN_TYPE_LABELS.pixel_quilt).toBe('Pixel quilt');
    expect(cellNoun('mosaic')).toBe('Tiles');
    expect(cellNoun('pixel_quilt')).toBe('Squares');
  });

  it('shows mosaics as tiles and quilts as fabric blocks', () => {
    expect(defaultRenderMode('mosaic', 'edit')).toBe('tile');
    expect(defaultRenderMode('mosaic', 'read')).toBe('tile');
    expect(defaultRenderMode('pixel_quilt', 'read')).toBe('block');
  });

  it('measures mosaics by tile size and quilts by finished square', () => {
    expect(physicalUnit('mosaic', {}, defaults)).toBe(20);
    expect(physicalUnit('mosaic', { tileSizeMm: 12 }, defaults)).toBe(12);
    expect(physicalUnit('pixel_quilt', {}, defaults)).toBe(2);
    expect(physicalUnit('pixel_quilt', { quiltSquareIn: 1.5 }, defaults)).toBe(1.5);
    expect(groutMmFor('mosaic', { groutMm: 3 })).toBe(3);
    expect(groutMmFor('mosaic', {})).toBe(2);
    expect(groutMmFor('fuse_bead', { groutMm: 3 })).toBe(0);
  });

  it('gives new mosaics and quilts their size fields', () => {
    expect(sizingMeta('mosaic', defaults)).toEqual({
      tileSizeMm: 20,
      groutMm: 2,
      groutColor: 'grey',
    });
    expect(
      sizingMeta('mosaic', defaults, { tileSizeMm: 25, groutMm: 0, groutColor: 'white' }),
    ).toEqual({ tileSizeMm: 25, groutMm: 0, groutColor: 'white' });
    expect(sizingMeta('pixel_quilt', defaults, { quiltSquareIn: 1 })).toEqual({ quiltSquareIn: 1 });
  });

  it('draws bold guides at each tile sheet edge for mosaics', () => {
    expect(boldLineInterval('mosaic', {})).toBe(15); // 20 mm: 15 x 15 a sheet
    expect(boldLineInterval('mosaic', { tileSizeMm: 10 })).toBe(29);
    expect(boardSideFor('mosaic', { tileSizeMm: 25 })).toBe(12);
    expect(boardSideFor('fuse_bead', { boardPegs: 14 })).toBe(14);
    expect(boardSideFor('pixel_quilt', {})).toBeNull();
    expect(boardSideFor('cross_stitch', {})).toBeNull();
  });

  it('styles the tile view from the grout gap and colour', () => {
    expect(tileStyleFor('mosaic', {})).toEqual({ groutColor: '#9b9893', groutFraction: 2 / 22 });
    expect(tileStyleFor('mosaic', { groutColor: 'white' }, 'black')?.groutColor).toBe('#2b2927');
    expect(tileStyleFor('pixel_quilt', {})).toBeNull();
  });

  it('notes that mosaic and quilt colours are a DMC reference', () => {
    expect(paletteNote('mosaic')).toContain('colour reference');
    expect(paletteNote('pixel_quilt')).toContain('fabric');
    expect(paletteNote('cross_stitch')).toBeNull();
  });

  describe('fuse-bead pegboard shapes', () => {
    it('square by default; hexagon and round are one board on a hex lattice', () => {
      expect(boardShapeOptions('fuse_bead').map((o) => o.value)).toEqual([
        'square',
        'hexagon',
        'round',
      ]);
      expect(boardShapeOptions('cross_stitch')).toEqual([]);
      expect(patternBoardShape('fuse_bead', {})).toBe('square');
      expect(isShapedBoard('fuse_bead', {})).toBe(false);
      expect(isShapedBoard('fuse_bead', { boardShape: 'round' })).toBe(true);
      expect(renderModesFor('fuse_bead', {})).toBeNull();
      expect(renderModesFor('fuse_bead', { boardShape: 'hexagon' })).toEqual([
        'bead',
        'symbol',
        'number',
      ]);
    });

    it('sizes a new board from pegs across and remembers the shape', () => {
      expect(shapedBoardSize('fuse_bead', 'hexagon')).toEqual({ width: 31, height: 31 });
      expect(shapedBoardSize('fuse_bead', 'round', 7)).toEqual({ width: 7, height: 9 });
      expect(shapedBoardSize('fuse_bead', 'square', 7)).toBeNull();
      expect(shapedBoardSize('diamond', 'hexagon', 7)).toBeNull();
      const sizing = { fabricCount: 14, drillSizeMm: 2.5 };
      expect(sizingMeta('fuse_bead', sizing, { boardShape: 'hexagon', boardPegs: 25 })).toEqual({
        beadCatalogueId: 'perler',
        boardPegs: 25,
        boardShape: 'hexagon',
      });
      // square boards: exactly as before
      expect(sizingMeta('fuse_bead', sizing, { boardPegs: 29 })).toEqual({
        beadCatalogueId: 'perler',
        boardPegs: 29,
      });
    });
  });
});

describe('offersFusedView', () => {
  it('offers the ironed view for fuse beads on a square pegboard only', () => {
    expect(offersFusedView('fuse_bead')).toBe(true);
    expect(offersFusedView('fuse_bead', { boardShape: 'hexagon' })).toBe(false);
    expect(offersFusedView('cross_stitch')).toBe(false);
    expect(offersFusedView('bead_weaving')).toBe(false);
  });
});
