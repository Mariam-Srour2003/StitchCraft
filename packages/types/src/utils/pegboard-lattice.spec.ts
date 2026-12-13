import type { CellLattice } from './offset-lattice';
import { encodeGrid } from '../models/grid';
import {
  countLatticeCellsByIndex,
  HEX_ROW_PITCH,
  latticeCellAt,
  latticeCellCentre,
  latticeCellCount,
  latticeExtent,
  latticeGuideLines,
  latticeHasCell,
  latticeHeightFor,
  latticeMask,
  latticeMirrorColumn,
  latticeNeighbours,
  latticeOutlinePolygon,
  latticeSampleSize,
  latticeWidthFor,
  pegboardLattice,
  pegboardSize,
  SQUARE_LATTICE,
} from './offset-lattice';

const HEX = pegboardLattice('hexagon');
const ROUND = pegboardLattice('round');
const PEYOTE: CellLattice = { offset: 'columns', cellAspect: 1.6 / 1.3 };
const BRICK: CellLattice = { offset: 'rows', cellAspect: 1.3 / 1.6 };

/** The mask as strings, `#` for a peg and `.` for a missing one. */
function maskRows(lattice: CellLattice, width: number, height: number): string[] {
  const mask = latticeMask(lattice, width, height);
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) row += !mask || mask[y * width + x] ? '#' : '.';
    rows.push(row);
  }
  return rows;
}

describe('pegboard lattice', () => {
  it('packs pegs hexagonally: rows sqrt(3)/2 apart, odd rows half a peg along', () => {
    expect(HEX).toEqual({ offset: 'rows', cellAspect: HEX_ROW_PITCH, outline: 'hexagon' });
    const a = latticeCellCentre(HEX, 2, 2);
    const b = latticeCellCentre(HEX, 2, 3);
    const c = latticeCellCentre(HEX, 1, 3);
    // every neighbour is exactly one peg pitch away
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(1);
    expect(Math.hypot(c.x - a.x, c.y - a.y)).toBeCloseTo(1);
    expect(b.y - a.y).toBeCloseTo(Math.sqrt(3) / 2);
  });

  describe('sizes', () => {
    it('a hexagon board is as many rows as pegs across, always odd', () => {
      expect(pegboardSize('hexagon', 31)).toEqual({ width: 31, height: 31 });
      expect(pegboardSize('hexagon', 30)).toEqual({ width: 31, height: 31 });
      expect(pegboardSize('hexagon', 1)).toEqual({ width: 3, height: 3 });
    });

    it('a round board gets enough rows for its circle', () => {
      // radius 3 pegs + half a peg of board = 3.5; rows 0.866 apart -> 4 either side
      expect(pegboardSize('round', 7)).toEqual({ width: 7, height: 9 });
      expect(pegboardSize('round', 3)).toEqual({ width: 3, height: 5 });
    });

    it('rows follow from the board, not the photo', () => {
      expect(latticeHeightFor(HEX, 25, 2)).toBe(25);
      expect(latticeHeightFor(ROUND, 7, 0.5)).toBe(9);
      expect(latticeWidthFor(HEX, 25, 3)).toBe(25);
      expect(latticeWidthFor(ROUND, 9, 1)).toBe(7);
    });
  });

  describe('which pegs exist', () => {
    it('hexagon, 5 across: 3 + 4 + 5 + 4 + 3 = 19 pegs', () => {
      // Odd rows are drawn half a peg to the right, so row 1's four pegs
      // sit centred over row 2's five.
      expect(maskRows(HEX, 5, 5)).toEqual(['.###.', '####.', '#####', '####.', '.###.']);
      expect(latticeCellCount(HEX, 5, 5)).toBe(19);
    });

    it('hexagon counts are centred hexagonal numbers: 3s(s-1)+1 for s pegs a side', () => {
      expect(latticeCellCount(HEX, 3, 3)).toBe(7);
      expect(latticeCellCount(HEX, 7, 7)).toBe(37);
      // Hama's large hexagonal board: 721 pegs, 16 a side, 31 across
      expect(latticeCellCount(HEX, 31, 31)).toBe(721);
    });

    it('round, 7 across: 7 + 2x6 + 2x5 + 2x4 = 37 pegs, top and bottom rows empty', () => {
      // rows 1 apart vertically by 0.866: row +-1 keeps |dx| <= 2.5, +-2 keeps
      // |dx| <= 2, +-3 (dy 2.6) keeps |dx| <= 1.5 (1.5^2 + 2.6^2 = 9, on the circle)
      const size = pegboardSize('round', 7);
      expect(maskRows(ROUND, size.width, size.height)).toEqual([
        '.......',
        '.####..',
        '.#####.',
        '######.',
        '#######',
        '######.',
        '.#####.',
        '.####..',
        '.......',
      ]);
      expect(latticeCellCount(ROUND, size.width, size.height)).toBe(37);
    });

    it('round boards: 3 across has 7 pegs, 5 across 19', () => {
      const three = pegboardSize('round', 3);
      expect(latticeCellCount(ROUND, three.width, three.height)).toBe(7);
      const five = pegboardSize('round', 5);
      expect(latticeCellCount(ROUND, five.width, five.height)).toBe(19);
    });

    it('square, peyote and brick lattices have every cell', () => {
      expect(latticeMask(SQUARE_LATTICE, 4, 4)).toBeNull();
      expect(latticeMask(PEYOTE, 4, 4)).toBeNull();
      expect(latticeCellCount(BRICK, 4, 3)).toBe(12);
      expect(latticeHasCell(BRICK, 4, 0, 4, 3)).toBe(false);
    });
  });

  describe('neighbours', () => {
    const count = (lattice: CellLattice, x: number, y: number, w: number, h: number) =>
      latticeNeighbours(lattice, x, y, w, h).length;
    const sorted = (cells: { x: number; y: number }[]) => cells.map((c) => `${c.x},${c.y}`).sort();

    it('square: 8 inside, 3 in a corner', () => {
      expect(count(SQUARE_LATTICE, 1, 1, 3, 3)).toBe(8);
      expect(count(SQUARE_LATTICE, 0, 0, 3, 3)).toBe(3);
    });

    it('hexagon board: 6 inside, fewer on the edge, all one pitch away', () => {
      expect(count(HEX, 2, 2, 5, 5)).toBe(6);
      const centre = latticeCellCentre(HEX, 2, 2);
      for (const n of latticeNeighbours(HEX, 2, 2, 5, 5)) {
        const c = latticeCellCentre(HEX, n.x, n.y);
        expect(Math.hypot(c.x - centre.x, c.y - centre.y)).toBeCloseTo(1);
      }
      // a corner of the top row: one beside it, two below
      expect(sorted(latticeNeighbours(HEX, 1, 0, 5, 5))).toEqual(['0,1', '1,1', '2,0']);
      // an odd (shifted) row looks at x and x+1 in the rows around it
      expect(sorted(latticeNeighbours(HEX, 1, 1, 5, 5))).toEqual([
        '0,1',
        '1,0',
        '1,2',
        '2,0',
        '2,1',
        '2,2',
      ]);
    });

    it('brick: 6, the rows around shifted half a bead', () => {
      expect(sorted(latticeNeighbours(BRICK, 2, 2, 6, 6))).toEqual([
        '1,1',
        '1,2',
        '1,3',
        '2,1',
        '2,3',
        '3,2',
      ]);
    });

    it('peyote: 6, the columns around shifted half a bead', () => {
      // column 1 sits half a bead lower, so it touches rows y and y+1 of columns 0 and 2
      expect(sorted(latticeNeighbours(PEYOTE, 1, 2, 6, 6))).toEqual([
        '0,2',
        '0,3',
        '1,1',
        '1,3',
        '2,2',
        '2,3',
      ]);
      expect(sorted(latticeNeighbours(PEYOTE, 2, 2, 6, 6))).toEqual([
        '1,1',
        '1,2',
        '2,1',
        '2,3',
        '3,1',
        '3,2',
      ]);
    });

    it('neighbours are mutual', () => {
      for (const lattice of [HEX, BRICK, PEYOTE, SQUARE_LATTICE]) {
        for (let y = 0; y < 5; y++) {
          for (let x = 0; x < 5; x++) {
            if (!latticeHasCell(lattice, x, y, 5, 5)) continue;
            for (const n of latticeNeighbours(lattice, x, y, 5, 5)) {
              expect(sorted(latticeNeighbours(lattice, n.x, n.y, 5, 5))).toContain(`${x},${y}`);
            }
          }
        }
      }
    });
  });

  describe('hit-testing', () => {
    it('a peg centre hits that peg', () => {
      for (const [x, y] of [
        [2, 2],
        [1, 1],
        [3, 4],
      ]) {
        const c = latticeCellCentre(HEX, x, y);
        expect(latticeCellAt(HEX, c.x, c.y, 5, 5)).toEqual({ x, y });
      }
    });

    it('between two rows, the nearer peg wins', () => {
      const upper = latticeCellCentre(HEX, 2, 2); // (2.5, 2.165)
      const lower = latticeCellCentre(HEX, 2, 3); // (3.0, 3.031)
      const towardsLower = {
        x: upper.x + (lower.x - upper.x) * 0.55,
        y: upper.y + (lower.y - upper.y) * 0.55,
      };
      const towardsUpper = {
        x: upper.x + (lower.x - upper.x) * 0.45,
        y: upper.y + (lower.y - upper.y) * 0.45,
      };
      expect(latticeCellAt(HEX, towardsLower.x, towardsLower.y, 5, 5)).toEqual({ x: 2, y: 3 });
      expect(latticeCellAt(HEX, towardsUpper.x, towardsUpper.y, 5, 5)).toEqual({ x: 2, y: 2 });
    });

    it('outside the outline hits nothing', () => {
      // top-left corner of the chart: the missing peg (0, 0)
      const missing = latticeCellCentre(HEX, 0, 0);
      expect(latticeCellAt(HEX, missing.x, missing.y, 5, 5)).toBeNull();
      // just inside the first real peg of that row
      const first = latticeCellCentre(HEX, 1, 0);
      expect(latticeCellAt(HEX, first.x - 0.4, first.y, 5, 5)).toEqual({ x: 1, y: 0 });
      expect(latticeCellAt(HEX, first.x - 0.6, first.y, 5, 5)).toBeNull();
      expect(latticeCellAt(HEX, -0.1, 1, 5, 5)).toBeNull();
      const extent = latticeExtent(HEX, 5, 5);
      expect(latticeCellAt(HEX, extent.width + 0.1, 1, 5, 5)).toBeNull();
    });
  });

  it('mirrors a peg onto a peg across the board', () => {
    // row 1 is shifted, so peg 0 mirrors to peg 3 (not 4, which is missing)
    expect(latticeMirrorColumn(HEX, 0, 1, 5, 5)).toBe(3);
    expect(latticeMirrorColumn(HEX, 1, 0, 5, 5)).toBe(3);
    expect(latticeMirrorColumn(HEX, 2, 2, 5, 5)).toBe(2);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        if (!latticeHasCell(HEX, x, y, 5, 5)) continue;
        const mx = latticeMirrorColumn(HEX, x, y, 5, 5);
        expect(latticeHasCell(HEX, mx, y, 5, 5)).toBe(true);
        const a = latticeCellCentre(HEX, x, y);
        const b = latticeCellCentre(HEX, mx, y);
        expect((a.x + b.x) / 2).toBeCloseTo(2.5);
      }
    }
    expect(latticeMirrorColumn(SQUARE_LATTICE, 0, 1, 5, 5)).toBe(4);
    expect(latticeMirrorColumn(BRICK, 0, 1, 5, 5)).toBe(4);
  });

  it('draws the outline half a peg outside the outer pegs, inside the chart', () => {
    const extent = latticeExtent(HEX, 5, 5);
    const hex = latticeOutlinePolygon(HEX, 5, 5);
    expect(hex).toHaveLength(7); // six corners, closed
    for (const p of hex ?? []) {
      expect(p.x).toBeGreaterThanOrEqual(-1e-9);
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(p.x).toBeLessThanOrEqual(extent.width + 1e-9);
      expect(p.y).toBeLessThanOrEqual(extent.height + 1e-9);
    }
    const size = pegboardSize('round', 7);
    const roundExtent = latticeExtent(ROUND, size.width, size.height);
    for (const p of latticeOutlinePolygon(ROUND, size.width, size.height) ?? []) {
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(p.y).toBeLessThanOrEqual(roundExtent.height + 1e-9);
    }
    expect(latticeOutlinePolygon(BRICK, 5, 5)).toBeNull();
  });

  it('has no board-edge guides (one board) and samples like brick', () => {
    expect(latticeGuideLines(HEX, 5, 5, 29)).toEqual([]);
    expect(latticeSampleSize(HEX, 5, 5)).toEqual({ width: 11, height: 5 });
  });

  it('counts beads on real pegs only', () => {
    const grid = encodeGrid(Array.from({ length: 5 }, () => [0, 0, 1, 0, 0]));
    // column 2 is on the board in every row; 19 pegs in all
    expect(countLatticeCellsByIndex(grid, 5, 5, 2, HEX)).toEqual([14, 5]);
    expect(countLatticeCellsByIndex(grid, 5, 5, 2, SQUARE_LATTICE)).toEqual([20, 5]);
  });
});
