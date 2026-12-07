import {
  boldLineInterval,
  canvasMeshOptions,
  cellNoun,
  defaultRenderMode,
  physicalUnit,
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
