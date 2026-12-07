import type { Pattern } from '@hobbygrid/types';
import { decodeGrid, encodeGrid } from '@hobbygrid/types';

import { quiltGuide, sheetGuide } from './craft-guides';

const make = (overrides: Partial<Pattern>): Pattern => ({
  id: 'p',
  projectId: 'proj',
  name: 'Test',
  type: 'mosaic',
  width: 2,
  height: 1,
  palette: [
    { index: 0, symbol: 'A', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 } } },
    { index: 1, symbol: 'B', color: { hex: '#0000ff', rgb: { r: 0, g: 0, b: 255 } } },
  ],
  grid: encodeGrid([[0, 1]]),
  meta: { createdFrom: 'blank' },
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

describe('sheetGuide', () => {
  it('splits a mosaic into sheet sections and counts the tiles in each', () => {
    // 20 x 16 tiles of 20 mm (15 x 15 a sheet), the bottom row empty.
    const rows = Array.from({ length: 16 }, (_, y) =>
      new Array<number | null>(20).fill(y === 15 ? null : 0),
    );
    const pattern = make({ width: 20, height: 16, grid: encodeGrid(rows) });
    const guide = sheetGuide(pattern, decodeGrid(pattern.grid, 20));
    expect(guide).toMatchObject({ sheetSide: 15, across: 2, down: 2 });
    expect(guide?.sections.map((s) => [s.label, s.tiles])).toEqual([
      ['A1', 225],
      ['A2', 75], // 5 columns x 15 rows
      ['B1', 0], // row 16 is empty
      ['B2', 0],
    ]);
  });

  it('uses the pattern’s tile size: 25 mm sheets are 12 x 12', () => {
    const pattern = make({ width: 30, height: 12, meta: { createdFrom: 'blank', tileSizeMm: 25 } });
    const guide = sheetGuide(pattern, decodeGrid(pattern.grid, 30));
    expect(guide?.sections.map((s) => s.label)).toEqual(['A1', 'A2', 'A3']);
  });

  it('is null for crafts without sheets', () => {
    expect(sheetGuide(make({ type: 'fuse_bead' }), [])).toBeNull();
    expect(sheetGuide(make({ type: 'pixel_quilt' }), [])).toBeNull();
  });
});

describe('quiltGuide', () => {
  const pattern = make({
    type: 'pixel_quilt',
    width: 6,
    height: 2,
    grid: encodeGrid([
      [0, 0, 1, 0, 0, 0],
      [1, 1, 1, 1, 0, 0],
    ]),
    meta: { createdFrom: 'blank', quiltSquareIn: 2 },
  });
  const grid = decodeGrid(pattern.grid, 6);

  it('lists cutting per colour, most squares first, with yardage', () => {
    const guide = quiltGuide(pattern, grid, [7, 5]);
    expect(guide).toMatchObject({ finished: '2', cut: '2½', totalYards: '1/4 yd' });
    expect(guide?.cutting).toEqual([
      {
        symbol: 'A',
        hex: '#ff0000',
        text: 'A: cut 1 strip 2½" × WOF, subcut 7 squares',
        yards: '1/8 yd',
      },
      {
        symbol: 'B',
        hex: '#0000ff',
        text: 'B: cut 1 strip 2½" × WOF, subcut 5 squares',
        yards: '1/8 yd',
      },
    ]);
  });

  it('gives the piecing order row by row and a strip-piecing hint', () => {
    const guide = quiltGuide(pattern, grid, [7, 5]);
    expect(guide?.piecing).toEqual(['Row 1: A ×2, B, A ×3', 'Row 2: B ×4, A ×2']);
    expect(guide?.stripHint).toBe(
      'Strip piecing: 4 runs of same-colour squares can each be cut as one 2½"-tall rectangle (squares × 2" + ½" long, up to the 42" width of fabric), saving 7 seams.',
    );
  });

  it('has no hint when no squares of a colour sit side by side', () => {
    const checker = make({ type: 'pixel_quilt', grid: encodeGrid([[0, 1]]) });
    expect(quiltGuide(checker, decodeGrid(checker.grid, 2), [1, 1])?.stripHint).toBeNull();
  });

  it('is null for other crafts', () => {
    expect(quiltGuide(make({ type: 'mosaic' }), grid, [1])).toBeNull();
  });
});
