import {
  boldLineInterval,
  cellNoun,
  countsConfetti,
  defaultRenderMode,
  hasMirrorView,
  physicalUnit,
  printsBoardPages,
  sizingMeta,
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
});

describe('printsBoardPages', () => {
  it('is true only for crafts built on pegboards', () => {
    expect(printsBoardPages('fuse_bead')).toBe(true);
    expect(printsBoardPages('cross_stitch')).toBe(false);
    expect(printsBoardPages('diamond')).toBe(false);
    expect(printsBoardPages('color_by_number')).toBe(false);
  });
});
