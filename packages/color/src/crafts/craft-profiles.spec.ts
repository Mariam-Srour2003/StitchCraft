import { PATTERN_TYPE_VALUES } from '@hobbygrid/types';

import { CRAFT_PROFILES, craftProfile } from './craft-profiles';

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
      boardGuides: 'pegboard',
    });
    expect(p.shopping.unit).toBe('pack');
  });

  it('fuse beads and mosaics draw board guides, only cross-stitch has partial stitches', () => {
    const with_ = (key: 'boardGuides' | 'partialStitches') =>
      PATTERN_TYPE_VALUES.filter((t) => craftProfile(t)[key]);
    expect(with_('boardGuides')).toEqual(['fuse_bead', 'mosaic']);
    expect(craftProfile('fuse_bead').boardGuides).toBe('pegboard');
    expect(craftProfile('mosaic').boardGuides).toBe('tile-sheet');
    expect(with_('partialStitches')).toEqual(['cross_stitch']);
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
    expect(p.shopping).toEqual({ group: 'tiles', unit: 'sheet', columnLabel: 'Tile sheets' });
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
    expect(p.shopping).toEqual({ group: 'fabric', unit: 'yard', columnLabel: 'Yards' });
    expect(p.paletteNote).toMatch(/fabric/);
    expect(p.chartPages).toEqual(['cutting-list', 'piecing-order']);
  });

  it('existing crafts keep 24 starting colours and no palette note', () => {
    for (const type of ['cross_stitch', 'color_by_number', 'diamond', 'fuse_bead'] as const) {
      expect(craftProfile(type).converter.defaultColorCount).toBe(24);
      expect(craftProfile(type).paletteNote).toBeUndefined();
    }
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
      mosaic: 'Tile legend',
      pixel_quilt: 'Fabric legend',
    });
  });

  it('estimates hours at your pace only for crafts worked one cell at a time', () => {
    const paced = PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).paceEstimate);
    expect(paced.sort()).toEqual(['cross_stitch', 'diamond', 'fuse_bead']);
  });
});
