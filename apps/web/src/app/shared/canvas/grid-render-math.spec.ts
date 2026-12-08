import type { PaletteEntry } from '@hobbygrid/types';
import { pegboardLattice } from '@hobbygrid/types';

import {
  cellSizeForZoom,
  colorHexForCell,
  CONFETTI_HEAT_THRESHOLDS,
  confettiHeatStep,
  DARK_GRID_THEME,
  glyphForMode,
  isBoldGridLine,
  mirrorColumn,
  mirrorPointX,
  LIGHT_GRID_THEME,
  latticeCanvasSize,
  latticePixelToCell,
  pixelToCell,
} from './grid-render-math';

const palette: PaletteEntry[] = [
  { index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
  { index: 1, symbol: 'B', color: { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 } } },
];

describe('isBoldGridLine', () => {
  it('is bold on every 10th line, starting at 0', () => {
    expect(isBoldGridLine(0)).toBe(true);
    expect(isBoldGridLine(10)).toBe(true);
    expect(isBoldGridLine(20)).toBe(true);
  });

  it('is not bold on other lines', () => {
    expect(isBoldGridLine(1)).toBe(false);
    expect(isBoldGridLine(9)).toBe(false);
    expect(isBoldGridLine(11)).toBe(false);
  });
});

describe('cellSizeForZoom', () => {
  it('returns the base size at 100% zoom', () => {
    expect(cellSizeForZoom(20, 100)).toBe(20);
  });

  it('scales proportionally', () => {
    expect(cellSizeForZoom(20, 50)).toBe(10);
    expect(cellSizeForZoom(20, 200)).toBe(40);
  });

  it('never returns less than the minimum paintable size', () => {
    expect(cellSizeForZoom(20, 1)).toBeGreaterThanOrEqual(2);
  });
});

describe('pixelToCell', () => {
  const cellSize = 10;
  const width = 5;
  const height = 5;

  it('maps a pixel to its containing cell', () => {
    expect(pixelToCell(0, 0, cellSize, width, height)).toEqual({ x: 0, y: 0 });
    expect(pixelToCell(15, 25, cellSize, width, height)).toEqual({ x: 1, y: 2 });
  });

  it('maps the last pixel inside the grid to the last cell', () => {
    expect(pixelToCell(49, 49, cellSize, width, height)).toEqual({ x: 4, y: 4 });
  });

  it('returns null for pixels outside the grid bounds', () => {
    expect(pixelToCell(-1, 0, cellSize, width, height)).toBeNull();
    expect(pixelToCell(0, -1, cellSize, width, height)).toBeNull();
    expect(pixelToCell(50, 0, cellSize, width, height)).toBeNull();
    expect(pixelToCell(0, 50, cellSize, width, height)).toBeNull();
  });

  it('maps a click on a mirrored canvas back to the pattern column', () => {
    // On screen the leftmost column shows the pattern's last column.
    expect(pixelToCell(0, 0, cellSize, width, height, true)).toEqual({ x: 4, y: 0 });
    expect(pixelToCell(15, 25, cellSize, width, height, true)).toEqual({ x: 3, y: 2 });
    expect(pixelToCell(49, 49, cellSize, width, height, true)).toEqual({ x: 0, y: 4 });
    expect(pixelToCell(25, 0, cellSize, width, height, true)).toEqual({ x: 2, y: 0 }); // centre stays
    expect(pixelToCell(50, 0, cellSize, width, height, true)).toBeNull();
    expect(pixelToCell(-1, 0, cellSize, width, height, true)).toBeNull();
  });

  it('maps clicks on wider-than-tall cells (knit stitches) by the cell width', () => {
    // 10px rows, cells 14px wide (aspect 1.4): the grid is 70px x 50px.
    expect(pixelToCell(13, 9, cellSize, width, height, false, 1.4)).toEqual({ x: 0, y: 0 });
    expect(pixelToCell(14, 10, cellSize, width, height, false, 1.4)).toEqual({ x: 1, y: 1 });
    expect(pixelToCell(69, 49, cellSize, width, height, false, 1.4)).toEqual({ x: 4, y: 4 });
    // 55px is cell 5 with square cells (outside), but cell 3 with 14px-wide cells.
    expect(pixelToCell(55, 0, cellSize, width, height)).toBeNull();
    expect(pixelToCell(55, 0, cellSize, width, height, false, 1.4)).toEqual({ x: 3, y: 0 });
    expect(pixelToCell(70, 0, cellSize, width, height, false, 1.4)).toBeNull();
  });
});

describe('mirroring', () => {
  it('mirrorColumn flips whole columns and is its own inverse', () => {
    expect(mirrorColumn(0, 5, true)).toBe(4);
    expect(mirrorColumn(4, 5, true)).toBe(0);
    expect(mirrorColumn(1, 6, true)).toBe(4);
    for (let x = 0; x < 7; x++) {
      expect(mirrorColumn(mirrorColumn(x, 7, true), 7, true)).toBe(x);
      expect(mirrorColumn(x, 7, false)).toBe(x);
    }
  });

  it('mirrorPointX flips grid lines, corners and points inside cells', () => {
    expect(mirrorPointX(0, 5, true)).toBe(5); // left edge <-> right edge
    expect(mirrorPointX(2, 5, true)).toBe(3);
    expect(mirrorPointX(1.25, 5, true)).toBe(3.75); // a quarter into column 1 -> 3/4 into column 3
    expect(mirrorPointX(mirrorPointX(1.25, 5, true), 5, true)).toBe(1.25);
    expect(mirrorPointX(1.25, 5, false)).toBe(1.25);
  });

  it('a drawn cell and a click on it agree in both directions', () => {
    const cellSize = 10;
    const width = 6;
    for (let x = 0; x < width; x++) {
      const drawnLeft = mirrorColumn(x, width, true) * cellSize;
      expect(pixelToCell(drawnLeft + 5, 5, cellSize, width, 1, true)).toEqual({ x, y: 0 });
    }
  });
});

describe('glyphForMode', () => {
  it('returns the palette symbol in symbol mode', () => {
    expect(glyphForMode('symbol', 0, palette)).toBe('A');
    expect(glyphForMode('symbol', 1, palette)).toBe('B');
  });

  it('returns a 1-based index string in number mode', () => {
    expect(glyphForMode('number', 0, palette)).toBe('1');
    expect(glyphForMode('number', 1, palette)).toBe('2');
  });

  it('returns null for block, x-stitch, and diamond modes', () => {
    expect(glyphForMode('block', 0, palette)).toBeNull();
    expect(glyphForMode('x-stitch', 0, palette)).toBeNull();
    expect(glyphForMode('diamond', 0, palette)).toBeNull();
  });

  it('returns null for an out-of-range palette index', () => {
    expect(glyphForMode('symbol', 5, palette)).toBeNull();
    expect(glyphForMode('symbol', -1, palette)).toBeNull();
  });
});

describe('colorHexForCell', () => {
  it('resolves the hex for a valid palette index', () => {
    expect(colorHexForCell(1, palette)).toBe('#00FF00');
  });

  it('returns null for an out-of-range index (e.g. an empty cell)', () => {
    expect(colorHexForCell(-1, palette)).toBeNull();
    expect(colorHexForCell(99, palette)).toBeNull();
  });
});

describe('confettiHeatStep', () => {
  it('leaves blocks without confetti untinted', () => {
    expect(confettiHeatStep(0)).toBe(-1);
    expect(confettiHeatStep(Number.NaN)).toBe(-1);
  });

  it('bins density into rising steps', () => {
    expect(confettiHeatStep(0.01)).toBe(0);
    expect(confettiHeatStep(0.05)).toBe(1);
    expect(confettiHeatStep(0.2)).toBe(2);
    expect(confettiHeatStep(0.3)).toBe(3);
    expect(confettiHeatStep(1)).toBe(3);
  });

  it('has one semi-transparent colour per step in both themes', () => {
    for (const theme of [LIGHT_GRID_THEME, DARK_GRID_THEME]) {
      expect(theme.confettiHeat).toHaveLength(CONFETTI_HEAT_THRESHOLDS.length);
      for (const colour of theme.confettiHeat) expect(colour).toMatch(/^rgba\(.*0\.\d+\)$/);
    }
  });
});

describe('latticePixelToCell / latticeCanvasSize', () => {
  const peyote = { offset: 'columns' as const, cellAspect: 1.25 };
  const brick = { offset: 'rows' as const, cellAspect: 0.8 };

  it('matches pixelToCell on a square grid', () => {
    expect(latticePixelToCell(25, 45, 20, 5, 5)).toEqual(pixelToCell(25, 45, 20, 5, 5));
    expect(latticeCanvasSize(20, 5, 4)).toEqual({ width: 100, height: 80 });
  });

  it('peyote: hits the bead half a bead higher in shifted columns', () => {
    // beads 20 x 25 px; y = 30 px is bead 1 in column 0, still bead 0 in column 1
    expect(latticePixelToCell(10, 30, 20, 4, 4, peyote)).toEqual({ x: 0, y: 1 });
    expect(latticePixelToCell(30, 30, 20, 4, 4, peyote)).toEqual({ x: 1, y: 0 });
    expect(latticePixelToCell(30, 5, 20, 4, 4, peyote)).toBeNull();
    expect(latticeCanvasSize(20, 4, 4, peyote)).toEqual({ width: 80, height: 112.5 });
  });

  it('brick: hits the bead half a bead further left in shifted rows', () => {
    // beads 20 x 16 px; row 1 is shifted 10 px right
    expect(latticePixelToCell(25, 20, 20, 4, 4, brick)).toEqual({ x: 0, y: 1 });
    expect(latticePixelToCell(25, 5, 20, 4, 4, brick)).toEqual({ x: 1, y: 0 });
    expect(latticeCanvasSize(20, 4, 4, brick)).toEqual({ width: 90, height: 64 });
  });
});

describe('latticePixelToCell on a hexagon pegboard', () => {
  const hex = pegboardLattice('hexagon');
  const h = 20 * (Math.sqrt(3) / 2); // row pitch in px at 20 px per peg

  it('hits the nearest peg, staggered rows included', () => {
    expect(latticePixelToCell(30, h / 2, 20, 5, 5, hex)).toEqual({ x: 1, y: 0 });
    // row 1 is half a peg right: x 20 px is the centre of its first peg
    expect(latticePixelToCell(20, 1.5 * h, 20, 5, 5, hex)).toEqual({ x: 0, y: 1 });
    expect(latticePixelToCell(50, 2.5 * h, 20, 5, 5, hex)).toEqual({ x: 2, y: 2 });
  });

  it('misses outside the board', () => {
    expect(latticePixelToCell(10, h / 2, 20, 5, 5, hex)).toBeNull(); // no peg (0, 0)
    expect(latticePixelToCell(105, 1.5 * h, 20, 5, 5, hex)).toBeNull(); // past the last peg
  });

  it('sizes the canvas to 5.5 pegs by 5 rows', () => {
    expect(latticeCanvasSize(20, 5, 5, hex).width).toBe(110);
    expect(latticeCanvasSize(20, 5, 5, hex).height).toBeCloseTo(5 * h);
  });
});
