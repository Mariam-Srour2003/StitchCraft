import {
  boardSideFor,
  boldLineInterval,
  cellNoun,
  defaultRenderMode,
  groutMmFor,
  paletteNote,
  PATTERN_TYPE_LABELS,
  physicalUnit,
  sizingMeta,
  tileStyleFor,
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
});
