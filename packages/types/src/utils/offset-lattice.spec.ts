import type { Rgb } from '../models/color.model';
import type { CellLattice } from './offset-lattice';
import {
  latticeCellAt,
  latticeCellBox,
  latticeExtent,
  latticeGuideLines,
  latticeHeightFor,
  latticeSampleSize,
  latticeWidthFor,
  sampleLattice,
  SQUARE_LATTICE,
} from './offset-lattice';

const PEYOTE: CellLattice = { offset: 'columns', cellAspect: 1.6 / 1.3 };
const BRICK: CellLattice = { offset: 'rows', cellAspect: 1.3 / 1.6 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };

/** A raster where `colorAt(x, y)` paints each pixel. */
function raster(width: number, height: number, colorAt: (x: number, y: number) => Rgb): Rgb[] {
  const pixels: Rgb[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.push(colorAt(x, y));
  return pixels;
}

/** Cells as a string grid: B black, W white, g grey (a mix). */
function picture(cells: Rgb[], width: number): string[] {
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += width) {
    rows.push(
      cells
        .slice(i, i + width)
        .map((c) => (c.r === 0 ? 'B' : c.r === 255 ? 'W' : 'g'))
        .join(''),
    );
  }
  return rows;
}

describe('offset lattice geometry', () => {
  it('peyote pushes odd columns half a bead down; brick pushes odd rows half a bead right', () => {
    expect(latticeCellBox(PEYOTE, 0, 2)).toEqual({
      left: 0,
      top: 2 * PEYOTE.cellAspect,
      width: 1,
      height: PEYOTE.cellAspect,
    });
    expect(latticeCellBox(PEYOTE, 1, 2).top).toBeCloseTo(2.5 * PEYOTE.cellAspect);
    expect(latticeCellBox(BRICK, 3, 0).left).toBe(3);
    expect(latticeCellBox(BRICK, 3, 1).left).toBe(3.5);
    expect(latticeCellBox(SQUARE_LATTICE, 3, 1)).toEqual({ left: 3, top: 1, width: 1, height: 1 });
  });

  it('the stagger adds half a bead to the extent', () => {
    expect(latticeExtent(PEYOTE, 10, 4).width).toBe(10);
    expect(latticeExtent(PEYOTE, 10, 4).height).toBeCloseTo(4.5 * PEYOTE.cellAspect);
    expect(latticeExtent(BRICK, 10, 4).width).toBe(10.5);
    expect(latticeExtent(SQUARE_LATTICE, 10, 4)).toEqual({ width: 10, height: 4 });
  });
});

describe('latticeCellAt (hit-testing)', () => {
  it('square lattice: plain floor division', () => {
    expect(latticeCellAt(SQUARE_LATTICE, 2.5, 3.99, 5, 5)).toEqual({ x: 2, y: 3 });
    expect(latticeCellAt(SQUARE_LATTICE, 5, 0, 5, 5)).toBeNull();
  });

  it('peyote: a point in a shifted column belongs to the bead half a bead higher', () => {
    const a = PEYOTE.cellAspect;
    // 1.2 beads down: column 0 is in its second bead, column 1 (shifted) still in its first.
    expect(latticeCellAt(PEYOTE, 0.5, 1.2 * a, 4, 4)).toEqual({ x: 0, y: 1 });
    expect(latticeCellAt(PEYOTE, 1.5, 1.2 * a, 4, 4)).toEqual({ x: 1, y: 0 });
    // the notch above a shifted column's first bead is not a bead
    expect(latticeCellAt(PEYOTE, 1.5, 0.2 * a, 4, 4)).toBeNull();
    // the shifted column's last bead hangs below the others
    expect(latticeCellAt(PEYOTE, 1.5, 4.2 * a, 4, 4)).toEqual({ x: 1, y: 3 });
    expect(latticeCellAt(PEYOTE, 0.5, 4.2 * a, 4, 4)).toBeNull();
  });

  it('brick: a point in a shifted row belongs to the bead half a bead further left', () => {
    const a = BRICK.cellAspect;
    expect(latticeCellAt(BRICK, 1.2, 0.5 * a, 4, 4)).toEqual({ x: 1, y: 0 });
    expect(latticeCellAt(BRICK, 1.2, 1.5 * a, 4, 4)).toEqual({ x: 0, y: 1 });
    expect(latticeCellAt(BRICK, 0.2, 1.5 * a, 4, 4)).toBeNull();
    expect(latticeCellAt(BRICK, 4.2, 1.5 * a, 4, 4)).toEqual({ x: 3, y: 1 });
    expect(latticeCellAt(BRICK, 4.2, 0.5 * a, 4, 4)).toBeNull();
  });

  it('every bead centre hits its own bead', () => {
    for (const lattice of [PEYOTE, BRICK, SQUARE_LATTICE]) {
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 6; x++) {
          const box = latticeCellBox(lattice, x, y);
          const hit = latticeCellAt(
            lattice,
            box.left + box.width / 2,
            box.top + box.height / 2,
            6,
            5,
          );
          expect(hit).toEqual({ x, y });
        }
      }
    }
  });
});

describe('sampleLattice', () => {
  it('raster has one pixel per half bead along the offset', () => {
    expect(latticeSampleSize(PEYOTE, 4, 3)).toEqual({ width: 4, height: 7 });
    expect(latticeSampleSize(BRICK, 4, 3)).toEqual({ width: 9, height: 3 });
    expect(latticeSampleSize(SQUARE_LATTICE, 4, 3)).toEqual({ width: 4, height: 3 });
  });

  it('vertical stripes one bead wide: peyote columns stay solid', () => {
    const size = latticeSampleSize(PEYOTE, 4, 3);
    const stripes = raster(size.width, size.height, (x) => (x % 2 === 0 ? BLACK : WHITE));
    expect(picture(sampleLattice(stripes, PEYOTE, 4, 3), 4)).toEqual(['BWBW', 'BWBW', 'BWBW']);
  });

  it('vertical stripes one bead wide: brick rows shifted half a bead straddle two stripes', () => {
    const size = latticeSampleSize(BRICK, 4, 3);
    // stripes 2 raster pixels (one bead) wide, lined up with the unshifted rows
    const stripes = raster(size.width, size.height, (x) =>
      Math.floor(x / 2) % 2 === 0 ? BLACK : WHITE,
    );
    expect(picture(sampleLattice(stripes, BRICK, 4, 3), 4)).toEqual(['BWBW', 'gggg', 'BWBW']);
  });

  it('horizontal stripes: brick rows stay solid, peyote shifted columns straddle two', () => {
    const peyoteSize = latticeSampleSize(PEYOTE, 4, 3);
    const peyote = raster(peyoteSize.width, peyoteSize.height, (_x, y) =>
      Math.floor(y / 2) % 2 === 0 ? BLACK : WHITE,
    );
    expect(picture(sampleLattice(peyote, PEYOTE, 4, 3), 4)).toEqual(['BgBg', 'WgWg', 'BgBg']);

    const brickSize = latticeSampleSize(BRICK, 4, 3);
    const brick = raster(brickSize.width, brickSize.height, (_x, y) =>
      y % 2 === 0 ? BLACK : WHITE,
    );
    expect(picture(sampleLattice(brick, BRICK, 4, 3), 4)).toEqual(['BBBB', 'WWWW', 'BBBB']);
  });

  it('each bead takes the colour around its own centre, shift included', () => {
    // A black line one raster pixel (half a bead) tall at raster row 2.
    // Column 0's second bead covers raster rows 2-3; column 1 is shifted, so
    // its first bead covers rows 1-2. Both straddle the line; nothing else does.
    const size = latticeSampleSize(PEYOTE, 2, 2);
    const line = raster(size.width, size.height, (_x, y) => (y === 2 ? BLACK : WHITE));
    expect(picture(sampleLattice(line, PEYOTE, 2, 2), 2)).toEqual(['Wg', 'gW']);
  });

  it('square lattice passes the raster through and rejects the wrong size', () => {
    const pixels = raster(3, 2, (x) => (x === 1 ? BLACK : WHITE));
    expect(sampleLattice(pixels, SQUARE_LATTICE, 3, 2)).toEqual(pixels);
    expect(() => sampleLattice(pixels, PEYOTE, 3, 2)).toThrow(/expected/);
  });
});

describe('aspect sizing', () => {
  it('square lattice keeps the old width / aspect rule', () => {
    expect(latticeHeightFor(SQUARE_LATTICE, 60, 1.5)).toBe(40);
    expect(latticeWidthFor(SQUARE_LATTICE, 40, 1.5)).toBe(60);
  });

  it('peyote: tall beads mean fewer rows than columns for a square photo', () => {
    const rows = Math.round(latticeHeightFor(PEYOTE, 40, 1));
    // 40 beads x 1.3 mm = 52 mm wide; rows x 1.6 mm + half a bead = 52 mm
    expect(rows).toBe(32);
    const extent = latticeExtent(PEYOTE, 40, rows);
    expect(extent.width / extent.height).toBeCloseTo(1, 1);
  });

  it('brick: wide beads mean more rows than columns for a square photo', () => {
    const rows = Math.round(latticeHeightFor(BRICK, 40, 1));
    expect(rows).toBe(50);
    const extent = latticeExtent(BRICK, 40, rows);
    expect(extent.width / extent.height).toBeCloseTo(1, 1);
  });

  it('width and height helpers are inverses', () => {
    for (const lattice of [PEYOTE, BRICK, SQUARE_LATTICE]) {
      const height = latticeHeightFor(lattice, 37, 0.8);
      expect(latticeWidthFor(lattice, height, 0.8)).toBeCloseTo(37);
    }
  });
});

describe('latticeGuideLines', () => {
  it('peyote: straight lines between columns, stepped lines along the beads every 10 rows', () => {
    const lines = latticeGuideLines(PEYOTE, 20, 12, 10);
    const a = PEYOTE.cellAspect;
    // columns 0, 10, 20 straight down the whole chart
    expect(lines.slice(0, 3)).toEqual(
      [0, 10, 20].map((x) => [
        { x, y: 0 },
        { x, y: 12.5 * a },
      ]),
    );
    // rows 0 and 10: along each bead's top edge, half a bead lower in odd columns
    const row10 = lines[4];
    expect(row10[0]).toEqual({ x: 0, y: 10 * a });
    expect(row10[1]).toEqual({ x: 1, y: 10 * a });
    expect(row10[2].x).toBe(1);
    expect(row10[2].y).toBeCloseTo(10.5 * a);
    expect(lines).toHaveLength(5);
  });

  it('brick: straight lines between rows, stepped lines along the beads every 10 columns', () => {
    const lines = latticeGuideLines(BRICK, 12, 3, 10);
    const a = BRICK.cellAspect;
    expect(lines[0]).toEqual([
      { x: 0, y: 0 },
      { x: 12.5, y: 0 },
    ]);
    // the guide at column 10 steps half a bead right in row 1
    const column10 = lines[lines.length - 1];
    expect(column10.map((p) => p.x)).toEqual([10, 10, 10.5, 10.5, 10, 10]);
    expect(column10[5].y).toBeCloseTo(3 * a);
  });
});
