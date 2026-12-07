import {
  c2cInstructions,
  c2cRowStarts,
  filetInstructions,
  luma,
  otsuThreshold,
  twoLevelRows,
} from './crochet';

const _ = -1; // empty cell

describe('c2cInstructions', () => {
  it('works a 3 x 2 chart diagonal by diagonal from the bottom-right corner (by hand)', () => {
    // A B C   <- top
    // D E F   <- bottom; row 1 is F
    const rows = [
      [0, 1, 2],
      [3, 4, 5],
    ];
    const lines = c2cInstructions(rows);
    expect(lines.map((l) => l.text)).toEqual([
      'Row 1 (↗, increase): 1 F',
      'Row 2 (↙, increase): 1 C, 1 E',
      'Row 3 (↗, increase bottom, decrease top): 1 D, 1 B',
      'Row 4 (↙, decrease): 1 A',
    ]);
    expect(lines[1].cells).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 1 },
    ]);
  });

  it('grows to the widest diagonal and shrinks again on a square, grouping colours', () => {
    // 3 x 3: rows of 1, 2, 3, 2, 1 tiles.
    const rows = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const lines = c2cInstructions(rows);
    expect(lines.map((l) => l.cells.length)).toEqual([1, 2, 3, 2, 1]);
    expect(lines.map((l) => l.phase)).toEqual([
      'increase',
      'increase',
      'increase',
      'decrease',
      'decrease',
    ]);
    expect(lines.map((l) => l.direction)).toEqual(['↗', '↙', '↗', '↙', '↗']);
    // Row 3 runs bottom-left, centre, top-right: only the centre is on the 1s.
    expect(lines[2].text).toBe('Row 3 (↗, increase): 1 A, 1 B, 1 A');
    expect(lines[0].text).toBe('Row 1 (↗, increase): 1 B');
  });

  it('matches the "2 A, 1 B, 2 A" shape on a 5 x 5 chart, row 5 reading ↗', () => {
    const rows = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
    rows[2][2] = 1; // centre: on row 5, the widest diagonal
    expect(c2cInstructions(rows)[4].text).toBe('Row 5 (↗, increase): 2 A, 1 B, 2 A');
  });

  it('on a tall chart increases on the right and decreases on the left in the middle rows', () => {
    const rows = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]; // 2 wide, 4 tall
    expect(c2cInstructions(rows).map((l) => [l.cells.length, l.phase])).toEqual([
      [1, 'increase'],
      [2, 'increase'],
      [2, 'increase right, decrease left'],
      [2, 'increase right, decrease left'],
      [1, 'decrease'],
    ]);
  });

  it('names empty cells and copes with an empty chart', () => {
    expect(c2cInstructions([[_]])[0].text).toBe('Row 1 (↗, increase): 1 no tile');
    expect(c2cInstructions([])).toEqual([]);
  });

  it('labels each row at the bottom-left end of its diagonal', () => {
    expect(c2cRowStarts(3, 2)).toEqual([
      { row: 1, x: 2, y: 1 },
      { row: 2, x: 1, y: 1 },
      { row: 3, x: 0, y: 1 },
      { row: 4, x: 0, y: 0 },
    ]);
    expect(c2cRowStarts(0, 4)).toEqual([]);
  });
});

describe('filetInstructions', () => {
  it('reads filled blocks and open mesh, RS rows right to left from the bottom', () => {
    const rows = [
      [0, _, _, 0, 0], // row 2 (WS, left to right)
      [0, 0, _, _, _], // row 1 (RS, right to left)
    ];
    expect(filetInstructions(rows).map((l) => l.text)).toEqual([
      'Row 1 (RS): 3 open, 2 filled',
      'Row 2 (WS): 1 filled, 2 open, 2 filled',
    ]);
  });

  it('counts any colour as filled', () => {
    expect(filetInstructions([[2, 0, 1]])[0].runs).toEqual([{ filled: true, count: 3 }]);
  });
});

describe('otsuThreshold', () => {
  it('splits two clusters in the middle of the gap between them', () => {
    const t = otsuThreshold([10, 10, 10, 200, 200, 200]);
    expect(t).toBe(106);
  });

  it('separates a noisy dark and light group', () => {
    const values = [20, 25, 30, 35, 40, 180, 190, 200, 210, 220, 215];
    const t = otsuThreshold(values);
    expect(t).toBeGreaterThan(40);
    expect(t).toBeLessThanOrEqual(180);
  });

  it('returns 128 when there is nothing to split', () => {
    expect(otsuThreshold([90, 90, 90])).toBe(128);
    expect(otsuThreshold([])).toBe(128);
  });
});

describe('twoLevelRows', () => {
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 255, g: 255, b: 255 };
  const grey = { r: 120, g: 120, b: 120 };

  it('fills dark cells and leaves light ones open, cut-off from Otsu by default', () => {
    const { rows, cutoff } = twoLevelRows([black, white, white, black], 2, 2);
    expect(rows.map((r) => Array.from(r))).toEqual([
      [0, _],
      [_, 0],
    ]);
    expect(cutoff).toBe(128);
  });

  it('follows a user cut-off', () => {
    const pixels = [black, grey, white];
    expect(Array.from(twoLevelRows(pixels, 3, 1, 100).rows[0])).toEqual([0, _, _]);
    expect(Array.from(twoLevelRows(pixels, 3, 1, 200).rows[0])).toEqual([0, 0, _]);
  });

  it('uses BT.601 luma', () => {
    expect(luma({ r: 255, g: 0, b: 0 })).toBeCloseTo(76.245);
    expect(luma(white)).toBeCloseTo(255);
  });
});
