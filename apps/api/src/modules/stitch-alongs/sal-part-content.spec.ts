import type { PaletteEntry } from '@hobbygrid/types';
import { decodeGrid, encodeGrid, splitRowBands } from '@hobbygrid/types';

import { buildPartContent } from './sal-part-content';

const entry = (index: number, hex: string, symbol: string): PaletteEntry => ({
  index,
  symbol,
  color: { hex, rgb: { r: 0, g: 0, b: 0 } },
});

describe('buildPartContent', () => {
  const palette = [entry(0, '#111111', 'A'), entry(1, '#222222', 'B'), entry(2, '#333333', 'C')];
  const grid = encodeGrid([
    [2, 2, 2],
    [0, null, 2],
    [1, 1, 1],
  ]);

  it('cuts out the band and re-indexes only the colours it uses, keeping symbols', () => {
    const part = buildPartContent(grid, 3, palette, { rowStart: 0, rowEnd: 2 });
    expect(part.width).toBe(3);
    expect(part.height).toBe(2);
    expect(part.palette).toEqual([entry(0, '#333333', 'C'), entry(1, '#111111', 'A')]);
    expect(decodeGrid(part.rows, 3).map((r) => Array.from(r))).toEqual([
      [0, 0, 0],
      [1, -1, 0],
    ]);
  });

  it('covers the whole chart exactly once across the row bands', () => {
    const bands = splitRowBands(3, 2)!;
    const rows = bands.flatMap((band) => {
      const part = buildPartContent(grid, 3, palette, band);
      return decodeGrid(part.rows, 3).map((r) =>
        Array.from(r).map((i) => (i < 0 ? null : part.palette[i].color.hex)),
      );
    });
    expect(rows).toEqual([
      ['#333333', '#333333', '#333333'],
      ['#111111', null, '#333333'],
      ['#222222', '#222222', '#222222'],
    ]);
  });
});
