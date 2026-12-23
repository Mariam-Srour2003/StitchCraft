import type { Backstitch } from '@hobbygrid/types';

import { darkestColor, outlineBackstitches } from './auto-outline';

const color = (r: number, g: number, b: number) => ({ color: { rgb: { r, g, b } } });
// 0 black, 1 white, 2 near-white (ΔE about 1 from white), 3 red
const palette = [color(0, 0, 0), color(255, 255, 255), color(250, 250, 250), color(200, 20, 30)];
const rows = (...r: number[][]) => r.map((row) => Int16Array.from(row));

describe('outlineBackstitches', () => {
  it('outlines a block against a different colour as one line per straight run', () => {
    const grid = rows([1, 1, 1, 1], [1, 3, 3, 1], [1, 3, 3, 1], [1, 1, 1, 1]);
    const lines = outlineBackstitches(grid, palette, [], {
      paletteIndex: 0,
      strength: 'strong',
      againstFabric: false,
    });
    expect(lines).toHaveLength(4);
    expect(lines).toEqual(
      expect.arrayContaining([
        { x1: 1, y1: 1, x2: 3, y2: 1, paletteIndex: 0 },
        { x1: 1, y1: 3, x2: 3, y2: 3, paletteIndex: 0 },
        { x1: 1, y1: 1, x2: 1, y2: 3, paletteIndex: 0 },
        { x1: 3, y1: 1, x2: 3, y2: 3, paletteIndex: 0 },
      ]),
    );
  });

  it('leaves out barely different colours unless asked for all changes', () => {
    const grid = rows([1, 1, 2, 2], [1, 1, 2, 2]);
    const base = { paletteIndex: 0, againstFabric: false };
    expect(outlineBackstitches(grid, palette, [], { ...base, strength: 'strong' })).toEqual([]);
    // White against near-white is under 10 too: still nothing.
    expect(outlineBackstitches(grid, palette, [], { ...base, strength: 'all' })).toEqual([]);
  });

  it('ignores lone confetti stitches', () => {
    const grid = rows([1, 1, 1], [1, 3, 1], [1, 1, 1]);
    expect(
      outlineBackstitches(grid, palette, [], {
        paletteIndex: 0,
        strength: 'all',
        againstFabric: true,
      }),
    ).toEqual([]);
  });

  it('outlines against bare fabric only when asked, including the chart border', () => {
    const grid = rows([-1, -1, -1], [-1, 3, 3], [-1, 3, 3]);
    const options = { paletteIndex: 0, strength: 'strong' as const };
    expect(outlineBackstitches(grid, palette, [], { ...options, againstFabric: false })).toEqual(
      [],
    );
    const lines = outlineBackstitches(grid, palette, [], { ...options, againstFabric: true });
    expect(lines).toEqual(
      expect.arrayContaining([
        { x1: 1, y1: 1, x2: 3, y2: 1, paletteIndex: 0 }, // top, against fabric
        { x1: 1, y1: 3, x2: 3, y2: 3, paletteIndex: 0 }, // bottom, the chart edge
        { x1: 1, y1: 1, x2: 1, y2: 3, paletteIndex: 0 },
        { x1: 3, y1: 1, x2: 3, y2: 3, paletteIndex: 0 },
      ]),
    );
    expect(lines).toHaveLength(4);
  });

  it('never frames a fully stitched picture at the chart edge', () => {
    const grid = rows([1, 1, 3, 3], [1, 1, 3, 3]);
    const lines = outlineBackstitches(grid, palette, [], {
      paletteIndex: 0,
      strength: 'strong',
      againstFabric: true,
    });
    expect(lines).toEqual([{ x1: 2, y1: 0, x2: 2, y2: 2, paletteIndex: 0 }]);
  });

  it('keeps existing lines and never duplicates them', () => {
    const grid = rows([1, 3], [1, 3]);
    const existing: Backstitch[] = [{ x1: 1, y1: 2, x2: 1, y2: 0, paletteIndex: 3 }];
    const lines = outlineBackstitches(grid, palette, existing, {
      paletteIndex: 0,
      strength: 'strong',
      againstFabric: false,
    });
    expect(lines).toEqual(existing); // the same edge, drawn the other way round
  });
});

describe('darkestColor', () => {
  it('picks the lowest lightness', () => {
    expect(darkestColor(palette)).toBe(0);
    expect(darkestColor([color(255, 255, 255), color(200, 20, 30)])).toBe(1);
    expect(darkestColor([])).toBe(-1);
  });
});
