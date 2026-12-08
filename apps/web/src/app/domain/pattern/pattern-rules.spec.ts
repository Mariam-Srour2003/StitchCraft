import {
  boardShapeOptions,
  isShapedBoard,
  patternBoardShape,
  shapedBoardSize,
  boldLineInterval,
  cellNoun,
  defaultRenderMode,
  isStaggered,
  paletteNote,
  patternLattice,
  patternStitch,
  physicalUnit,
  renderModesFor,
  sizingMeta,
  stitchOptions,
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

  describe('bead weaving', () => {
    it('opens as seed beads, counts beads, guides every 10', () => {
      expect(defaultRenderMode('bead_weaving', 'edit')).toBe('seed-bead');
      expect(defaultRenderMode('bead_weaving', 'read')).toBe('seed-bead');
      expect(cellNoun('bead_weaving')).toBe('Beads');
      expect(boldLineInterval('bead_weaving', {})).toBe(10);
    });

    it('offers peyote and brick, peyote by default, stored in meta', () => {
      expect(stitchOptions('bead_weaving')).toEqual([
        { value: 'peyote', label: 'Peyote' },
        { value: 'brick', label: 'Brick' },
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
