import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildMaterialsListCsv } from './build-materials-list';

function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: 'p1',
    projectId: 'proj-1',
    name: 'Test',
    type: 'cross_stitch',
    width: 3,
    height: 1,
    palette: [
      {
        index: 0,
        symbol: 'A',
        color: {
          code: '310',
          name: 'Black',
          hex: '#000000',
          rgb: { r: 0, g: 0, b: 0 },
          lab: { l: 0, a: 0, b: 0 },
        },
      },
      {
        index: 1,
        symbol: 'B',
        color: { hex: '#123456', rgb: { r: 18, g: 52, b: 86 }, label: 'Sky, Custom' },
      },
    ],
    grid: encodeGrid([[0, 0, 1]]),
    meta: { createdFrom: 'blank' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildMaterialsListCsv', () => {
  it('includes a header row', () => {
    const csv = buildMaterialsListCsv(makePattern());
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC Code,Name,Hex,Count,Skeins');
  });

  it('counts stitches per color correctly', () => {
    const csv = buildMaterialsListCsv(makePattern());
    expect(csv).toContain('A,310,Black,#000000,2,1');
    expect(csv).toContain('B,,"Sky, Custom",#123456,1,1');
  });

  it('sorts rows by count, most-needed color first', () => {
    const csv = buildMaterialsListCsv(makePattern());
    const lines = csv.trim().split('\r\n');
    expect(lines[1]).toContain(',2'); // black (count 2) before sky (count 1)
    expect(lines[2]).toContain(',1');
  });

  it('quotes a name containing a comma', () => {
    const csv = buildMaterialsListCsv(makePattern());
    expect(csv).toContain('"Sky, Custom"');
  });

  it('produces just the header for an empty palette', () => {
    const csv = buildMaterialsListCsv(
      makePattern({ palette: [], grid: encodeGrid([[null, null, null]]) }),
    );
    expect(csv.trim()).toBe('Symbol,DMC Code,Name,Hex,Count,Skeins');
  });

  it('uses a "Drill bags" column for diamond patterns', () => {
    const csv = buildMaterialsListCsv(makePattern({ type: 'diamond' }));
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC Code,Name,Hex,Count,Drill bags');
    expect(csv).toContain('A,310,Black,#000000,2,1');
  });

  it('names the code column after the bead brand and buys beads in packs', () => {
    const hamaWhite = {
      code: 'H01',
      name: 'White',
      hex: '#E5ECF1',
      rgb: { r: 229, g: 236, b: 241 },
      lab: { l: 93, a: -1, b: -3 },
      brand: 'Hama',
      finish: 'solid' as const,
    };
    const csv = buildMaterialsListCsv(
      makePattern({
        type: 'fuse_bead',
        palette: [{ index: 0, symbol: 'A', color: hamaWhite }],
        grid: encodeGrid([[0, 0, 0]]),
      }),
    );
    expect(csv.split('\r\n')[0]).toBe('Symbol,Hama Code,Name,Hex,Count,Bead packs');
    expect(csv).toContain('A,H01,White,#E5ECF1,3,1');
  });

  it('estimates needlepoint yarn in yards at the pattern mesh', () => {
    // 100 x 100 stitches of black on 10-mesh = 100 sq in -> 150 yd + 10% = 165 yd
    const csv = buildMaterialsListCsv(
      makePattern({
        type: 'needlepoint',
        width: 100,
        height: 100,
        palette: [makePattern().palette[0]],
        grid: encodeGrid(Array.from({ length: 100 }, () => new Array(100).fill(0))),
        meta: { createdFrom: 'blank', meshCount: 10 },
      }),
    );
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC Code,Name,Hex,Count,Yarn (yards)');
    expect(csv).toContain('A,310,Black,#000000,10000,165');
  });

  it('buys latch-hook yarn in packs of 320 with 5% spare', () => {
    // 305 knots * 1.05 = 320.25 pieces -> 2 packs
    const csv = buildMaterialsListCsv(
      makePattern({
        type: 'latch_hook',
        width: 305,
        height: 1,
        palette: [makePattern().palette[0]],
        grid: encodeGrid([new Array(305).fill(0)]),
      }),
    );
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC Code,Name,Hex,Count,Yarn packs');
    expect(csv).toContain('A,310,Black,#000000,305,2');
  });

  it('has no buy column for color-by-number (painted, not bought by count)', () => {
    const csv = buildMaterialsListCsv(makePattern({ type: 'color_by_number' }));
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC Code,Name,Hex,Count');
  });

  it('knitting: DMC as a colour reference, stitch counts, no buy column', () => {
    const csv = buildMaterialsListCsv(makePattern({ type: 'knit_colorwork' }));
    expect(csv.split('\r\n')[0]).toBe('Symbol,DMC colour reference,Name,Hex,Count');
  });

  it('crochet: a colour reference and counts, no quantity estimate', () => {
    for (const type of ['crochet_c2c', 'crochet_tapestry', 'crochet_filet'] as const) {
      const csv = buildMaterialsListCsv(makePattern({ type }));
      expect(csv.split('\r\n')[0]).toBe('Symbol,DMC colour reference,Name,Hex,Count');
    }
  });

  it('adds a backstitch length column and counts its thread when lines exist', () => {
    const csv = buildMaterialsListCsv(
      makePattern({
        meta: {
          createdFrom: 'blank',
          fabricCount: 14,
          // 14 cells of line on 14-count = 2.54 cm, in the custom color (index 1)
          backstitches: [{ x1: 0, y1: 0, x2: 14, y2: 0, paletteIndex: 1 }],
        },
      }),
    );
    const [header, ...rows] = csv.trim().split('\r\n');
    expect(header).toBe('Symbol,DMC Code,Name,Hex,Count,Backstitch (cm),Skeins');
    expect(rows).toContain('B,,"Sky, Custom",#123456,1,3,1');
    expect(rows).toContain('A,310,Black,#000000,2,0,1');
  });

  it('adds a partial stitch column and counts their thread when there are any', () => {
    const csv = buildMaterialsListCsv(
      makePattern({
        meta: {
          createdFrom: 'blank',
          partialStitches: [
            { x: 0, y: 0, part: 'half-up', paletteIndex: 1 },
            { x: 0, y: 0, part: 'quarter-tl', paletteIndex: 1 },
          ],
        },
      }),
    );
    const [header, ...rows] = csv.trim().split('\r\n');
    expect(header).toBe('Symbol,DMC Code,Name,Hex,Count,Partial stitches,Skeins');
    expect(rows).toContain('B,,"Sky, Custom",#123456,1,2,1');
    expect(rows).toContain('A,310,Black,#000000,2,0,1');
  });

  it('lists seed beads for bead weaving in grams (5% spare, 200 a gram)', () => {
    const csv = buildMaterialsListCsv(
      makePattern({
        type: 'bead_weaving',
        width: 500,
        height: 1,
        grid: encodeGrid([new Array(500).fill(0)]),
        meta: { createdFrom: 'blank', beadStitch: 'peyote' },
      }),
    );
    const [header, ...rows] = csv.trim().split('\r\n');
    // DMC shades only stand in for seed beads (the profile's paletteNote, as for knitting).
    expect(header).toBe('Symbol,DMC colour reference,Name,Hex,Count,Grams');
    // 500 + 25 spare = 525 / 200 = 2.6 -> 3 g
    expect(rows).toContain('A,310,Black,#000000,500,3');
  });

  it('mosaic: tiles with 10% spare, then whole sheets for the tile size', () => {
    // 204 black tiles of 20 mm -> 225 with spare = one 15 x 15 sheet; 1 sky tile -> 2.
    const grid = encodeGrid([[...new Array(204).fill(0), 1]]);
    const csv = buildMaterialsListCsv(makePattern({ type: 'mosaic', width: 205, grid }));
    const lines = csv.trim().split('\r\n');
    // DMC only stands in for tile colours (paletteNote), so the column says so (#33's rule).
    expect(lines[0]).toBe(
      'Symbol,DMC colour reference,Name,Hex,Count,Tiles with 10% spare,Tile sheets',
    );
    expect(lines[1]).toBe('A,310,Black,#000000,204,225,1');
    expect(lines[2]).toBe('B,,"Sky, Custom",#123456,1,2,1');
    // 25 mm tiles come 144 to a sheet: 225 tiles need 2.
    const big = buildMaterialsListCsv(
      makePattern({
        type: 'mosaic',
        width: 205,
        grid,
        meta: { createdFrom: 'blank', tileSizeMm: 25 },
      }),
    );
    expect(big.split('\r\n')[1]).toBe('A,310,Black,#000000,204,225,2');
  });

  it('pixel quilt: yards and a cutting line per colour', () => {
    // 46 black squares at 2" finished: 3 strips of 2½" -> ¼ yd.
    const grid = encodeGrid([[...new Array(46).fill(0), 1]]);
    const csv = buildMaterialsListCsv(makePattern({ type: 'pixel_quilt', width: 47, grid }));
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe(
      'Symbol,DMC colour reference,Name,Hex,Count,Yards,Fabric to buy,"Cutting (2"" finished squares)"',
    );
    expect(lines[1]).toBe(
      'A,310,Black,#000000,46,0.25,¼ yd,"A: cut 3 strips 2½"" × WOF, subcut 46 squares"',
    );
    expect(lines[2]).toContain('B: cut 1 strip 2½"" × WOF, subcut 1 square');
  });

  it('pixel quilt: yards in eighths next to the numeric column, never only as a decimal', () => {
    // 120 squares at 2" finished, 16 a strip -> 8 strips of 2½" = 20" = 0.56 yd -> ⅝ yd.
    const grid = encodeGrid([new Array(120).fill(0)]);
    const csv = buildMaterialsListCsv(makePattern({ type: 'pixel_quilt', width: 120, grid }));
    const row = csv.trim().split('\r\n')[1];
    expect(row).toContain(',0.625,⅝ yd,');
  });
});
