import { boardRowLetter, mmToPoints, splitIntoBoards } from './board-layout';
import { boardsNeeded } from './index';

describe('splitIntoBoards', () => {
  it('labels boards in reading order, rows lettered and columns numbered', () => {
    const layout = splitIntoBoards(58, 40, 29);
    expect(layout.across).toBe(2);
    expect(layout.down).toBe(2);
    expect(layout.boards.map((b) => b.label)).toEqual(['A1', 'A2', 'B1', 'B2']);
    expect(layout.boards.map((b) => [b.row, b.column])).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
    ]);
  });

  it('gives each board its offset and size, with partial boards on the bottom and right', () => {
    const { boards } = splitIntoBoards(60, 40, 29);
    // 60 wide = 29 + 29 + 2; 40 high = 29 + 11
    expect(boards).toHaveLength(6);
    expect(boards[0]).toEqual({
      label: 'A1',
      row: 1,
      column: 1,
      x: 0,
      y: 0,
      width: 29,
      height: 29,
    });
    expect(boards[2]).toEqual({
      label: 'A3',
      row: 1,
      column: 3,
      x: 58,
      y: 0,
      width: 2,
      height: 29,
    });
    expect(boards[4]).toEqual({
      label: 'B2',
      row: 2,
      column: 2,
      x: 29,
      y: 29,
      width: 29,
      height: 11,
    });
    expect(boards[5]).toEqual({
      label: 'B3',
      row: 2,
      column: 3,
      x: 58,
      y: 29,
      width: 2,
      height: 11,
    });
  });

  it('covers every cell exactly once', () => {
    const width = 73;
    const height = 31;
    const { boards } = splitIntoBoards(width, height, 14);
    const area = boards.reduce((sum, b) => sum + b.width * b.height, 0);
    expect(area).toBe(width * height);
  });

  it('uses one board for a design smaller than a board', () => {
    expect(splitIntoBoards(10, 12, 57).boards).toEqual([
      { label: 'A1', row: 1, column: 1, x: 0, y: 0, width: 10, height: 12 },
    ]);
  });

  it('agrees with boardsNeeded', () => {
    for (const [w, h, pegs] of [
      [58, 40, 29],
      [100, 100, 57],
      [29, 29, 29],
      [1, 1, 29],
    ]) {
      const layout = splitIntoBoards(w, h, pegs);
      const needed = boardsNeeded(w, h, pegs);
      expect([layout.across, layout.down, layout.boards.length]).toEqual([
        needed.across,
        needed.down,
        needed.total,
      ]);
    }
  });
});

describe('boardRowLetter', () => {
  it('goes A..Z then AA, AB', () => {
    expect([1, 2, 26, 27, 28, 52, 53].map(boardRowLetter)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
    ]);
  });
});

describe('mmToPoints', () => {
  it('converts a 29-peg board of 5 mm beads (145 mm) to points', () => {
    expect(mmToPoints(29 * 5)).toBeCloseTo((145 / 25.4) * 72, 6);
    expect(mmToPoints(145)).toBeCloseTo(411.02, 2);
  });

  it('is 72 points per inch', () => {
    expect(mmToPoints(25.4)).toBeCloseTo(72, 10);
  });
});
