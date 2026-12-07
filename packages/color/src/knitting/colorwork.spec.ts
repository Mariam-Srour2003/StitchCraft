import { colorLetter, colorsPerRow, floatCheck, gaugeAspect, rowInstructions } from './colorwork';

const _ = -1; // empty cell

describe('floatCheck', () => {
  it('finds nothing when no colour is carried further than the limit', () => {
    const rows = [
      [0, 0, 1, 1, 1, 0],
      [0, 1, 0, 1, 0, 1],
    ];
    expect(floatCheck(rows, 5)).toEqual([]);
  });

  it('reports a colour carried past the limit, with knitted row numbers from the bottom', () => {
    // Top row: colour 0 floats behind 6 stitches of colour 1.
    const rows = [
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ];
    expect(floatCheck(rows, 5)).toEqual([{ row: 2, y: 0, color: 0, startX: 1, length: 6 }]);
  });

  it('respects the limit exactly: a float of N is fine, N + 1 is not', () => {
    expect(floatCheck([[0, 1, 1, 1, 1, 1, 0]], 5)).toEqual([]);
    expect(floatCheck([[0, 1, 1, 1, 1, 1, 0]], 4)).toHaveLength(1);
  });

  it('ignores stretches before a colour is joined and after it is dropped', () => {
    expect(floatCheck([[1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1]], 3)).toEqual([]);
  });

  it('counts empty cells in a float and reports every colour and row, bottom row first', () => {
    const rows = [
      [2, _, _, _, 2],
      [1, 0, 0, 0, 1],
    ];
    expect(floatCheck(rows, 2)).toEqual([
      { row: 1, y: 1, color: 1, startX: 1, length: 3 },
      { row: 2, y: 0, color: 2, startX: 1, length: 3 },
    ]);
  });

  it('accepts Int16Array rows', () => {
    expect(floatCheck([Int16Array.from([0, 1, 1, 1, 0])], 2)).toHaveLength(1);
  });
});

describe('colorsPerRow', () => {
  it('flags rows with more than two colours by default, ignoring empty cells', () => {
    const rows = [
      [0, 1, 2, 0], // 3 colours
      [0, 1, _, 1], // 2 colours
      [3, 3, 3, 3], // 1 colour
    ];
    expect(colorsPerRow(rows)).toEqual([{ row: 3, y: 0, colors: [0, 2, 1] }]);
  });

  it('takes a custom limit', () => {
    expect(colorsPerRow([[0, 1]], 1)).toEqual([{ row: 1, y: 0, colors: [1, 0] }]);
    expect(colorsPerRow([[0, 1, 2]], 3)).toEqual([]);
  });
});

describe('colorLetter', () => {
  it('names colours A-Z then AA, AB, ...', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(colorLetter)).toEqual([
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

describe('rowInstructions', () => {
  // Chart as drawn, top row first. Row 1 (bottom) is [0,0,0,0,1,1].
  const rows = [
    [1, 1, 0, 0, 0, 0], // row 3
    [0, 1, 1, 1, 1, 0], // row 2
    [0, 0, 0, 0, 1, 1], // row 1
  ];

  it('flat: row 1 at the bottom, RS rows right to left, WS rows left to right', () => {
    const lines = rowInstructions(rows, 'flat');
    expect(lines.map((l) => l.text)).toEqual([
      'Row 1 (RS): 2 B, 4 A',
      'Row 2 (WS): 1 A, 4 B, 1 A',
      'Row 3 (RS): 4 A, 2 B',
    ]);
    expect(lines.map((l) => [l.row, l.y, l.side, l.direction])).toEqual([
      [1, 2, 'RS', 'right-to-left'],
      [2, 1, 'WS', 'left-to-right'],
      [3, 0, 'RS', 'right-to-left'],
    ]);
  });

  it('in the round: every round right to left, no sides', () => {
    const asym = [
      [0, 1, 1],
      [0, 0, 1],
    ];
    const lines = rowInstructions(asym, 'round');
    expect(lines.map((l) => l.text)).toEqual(['Round 1: 1 B, 2 A', 'Round 2: 2 B, 1 A']);
    expect(lines.every((l) => l.side === null && l.direction === 'right-to-left')).toBe(true);
  });

  it('flat WS rows read the same chart row the other way from the round', () => {
    const asym = [
      [0, 1, 1],
      [0, 0, 1],
    ];
    expect(rowInstructions(asym, 'flat')[1].text).toBe('Row 2 (WS): 1 A, 2 B');
    expect(rowInstructions(asym, 'round')[1].text).toBe('Round 2: 2 B, 1 A');
  });

  it('groups runs of one colour and keeps the run data', () => {
    const [line] = rowInstructions([[2, 2, 2, 0, 0, 2, _, _]], 'flat');
    expect(line.runs).toEqual([
      { color: null, count: 2 },
      { color: 2, count: 1 },
      { color: 0, count: 2 },
      { color: 2, count: 3 },
    ]);
    expect(line.text).toBe('Row 1 (RS): 2 no stitch, 1 C, 2 A, 3 C');
  });

  it('uses a custom colour label', () => {
    const [line] = rowInstructions([[0, 1]], 'round', (i) => `MC${i}`);
    expect(line.text).toBe('Round 1: 1 MC1, 1 MC0');
  });

  it('defaults to flat knitting', () => {
    expect(rowInstructions([[0]])[0].text).toBe('Row 1 (RS): 1 A');
  });
});

describe('gaugeAspect', () => {
  it('is rows over stitches: 20 sts x 28 rows makes a stitch 1.4 times as wide as tall', () => {
    expect(gaugeAspect(20, 28)).toBeCloseTo(1.4);
    expect(gaugeAspect(10, 10)).toBe(1);
  });
});
