import {
  beadLetter,
  formatWordChartRow,
  isOddCountPeyote,
  loomIntro,
  loomWarpThreads,
  ODD_COUNT_TURNS,
  peyoteIntro,
  wordChart,
} from './bead-word-chart';

const E = -1;
const grid = (rows: number[][]) => rows.map((r) => Int16Array.from(r));

describe('beadLetter', () => {
  it('goes A..Z, then AA, AB, ...', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(beadLetter)).toEqual([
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

describe('wordChart: even-count flat peyote', () => {
  // 6 columns (odd columns half a bead lower), 3 beads per column.
  const peyote = grid([
    [0, 0, 0, 1, 1, 2],
    [0, 1, 2, 2, 0, 0],
    [1, 1, 1, 1, 1, 1],
  ]);
  const chart = wordChart(peyote, 6, 3, 'columns');

  it('strings rows 1 and 2 together: the top bead of every column, right to left', () => {
    expect(chart[0]).toMatchObject({
      label: 'Row 1&2',
      rows: [1, 2],
      direction: 'rtl',
      strung: true,
      beads: 6,
    });
    expect(formatWordChartRow(chart[0])).toBe('Row 1&2 (R→L): 1 C, 2 B, 3 A');
  });

  it('then one bead per stitch, every other column, turning at each edge', () => {
    // Row 3: even columns (0, 2, 4) of grid row 1, worked left to right.
    expect(formatWordChartRow(chart[1])).toBe('Row 3 (L→R): 1 A, 1 C, 1 A');
    // Row 4: odd columns (5, 3, 1), right to left.
    expect(formatWordChartRow(chart[2])).toBe('Row 4 (R→L): 1 A, 1 C, 1 B');
    expect(formatWordChartRow(chart[3])).toBe('Row 5 (L→R): 3 B');
    expect(formatWordChartRow(chart[4])).toBe('Row 6 (R→L): 3 B');
    expect(chart.map((r) => r.beads)).toEqual([6, 3, 3, 3, 3]);
    expect(chart.slice(1).every((r) => !r.strung)).toBe(true);
  });

  it('accounts for every bead exactly once', () => {
    const total = chart.reduce((sum, r) => sum + r.beads, 0);
    expect(total).toBe(6 * 3);
    // 2 x height worked rows: the strung pair, then rows 3..6
    expect(chart.flatMap((r) => r.rows)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('writes gaps as skips and leaves them out of the bead count', () => {
    const [first] = wordChart(grid([[0, E, E, 0]]), 4, 1, 'columns');
    expect(formatWordChartRow(first)).toBe('Row 1&2 (R→L): 1 A, 2 skip, 1 A');
    expect(first.beads).toBe(2);
  });

  it('spells the direction without arrows for fonts that lack them', () => {
    expect(formatWordChartRow(chart[1], { ascii: true })).toBe('Row 3 (L-R): 1 A, 1 C, 1 A');
  });
});

describe('wordChart: odd-count flat peyote', () => {
  // 5 columns: 0, 2 and 4 sit high, 1 and 3 half a bead lower. Worked by hand:
  // - Row 1&2: string the top bead of every column, right to left (5 beads),
  //   ending at column 0, which is high.
  // - Row 3, left to right: pick up column 0's second bead, skip the last
  //   bead strung and go through column 1's top bead; column 2's second
  //   bead, through column 3; column 4's second bead - and column 4 is the
  //   right edge: nothing to stitch into, so the figure-8 turn locks it and
  //   brings the thread out of that bead heading left. 3 beads.
  // - Row 4, right to left: columns 3 and 1 (2 beads), stitching through the
  //   row 3 beads; it ends through column 0's row 3 bead, at the left edge,
  //   which turns as usual.
  // - Rows 5 and 7 are like row 3 (3 beads, the modified turn at the right),
  //   rows 6 and 8 like row 4.
  const peyote = grid([
    [0, 0, 1, 1, 0],
    [1, 0, 1, 0, 1],
    [0, 1, 1, 1, 2],
    [2, 2, 0, 2, 2],
  ]);
  const chart = wordChart(peyote, 5, 4, 'columns');

  it('detects an odd number of columns (3 or more)', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(isOddCountPeyote)).toEqual([
      false,
      false,
      true,
      false,
      true,
      false,
      true,
    ]);
  });

  it('turns with a figure-8 after row 3 and the modified turn after rows 5, 7...', () => {
    expect(chart.map((r) => formatWordChartRow(r))).toEqual([
      'Row 1&2 (R→L): 1 A, 2 B, 2 A',
      'Row 3 (L→R): 3 B, then figure-8 turn',
      'Row 4 (R→L): 2 A',
      'Row 5 (L→R): 1 A, 1 B, 1 C, then modified turn',
      'Row 6 (R→L): 2 B',
      'Row 7 (L→R): 1 C, 1 A, 1 C, then modified turn',
      'Row 8 (R→L): 2 C',
    ]);
    expect(chart.map((r) => r.turn ?? null)).toEqual([
      null,
      'figure-8',
      null,
      'modified',
      null,
      'modified',
      null,
    ]);
  });

  it('alternates one bead more and one fewer, and uses every bead once', () => {
    expect(chart.map((r) => r.beads)).toEqual([5, 3, 2, 3, 2, 3, 2]);
    expect(chart.reduce((sum, r) => sum + r.beads, 0)).toBe(5 * 4);
    expect(chart.flatMap((r) => r.rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('the smallest odd count: 3 beads across', () => {
    const small = wordChart(
      grid([
        [0, 1, 0],
        [0, 0, 0],
        [1, 1, 1],
      ]),
      3,
      3,
      'columns',
    );
    expect(small.map((r) => formatWordChartRow(r, { ascii: true }))).toEqual([
      'Row 1&2 (R-L): 1 A, 1 B, 1 A',
      'Row 3 (L-R): 2 A, then figure-8 turn',
      'Row 4 (R-L): 1 A',
      'Row 5 (L-R): 2 B, then modified turn',
      'Row 6 (R-L): 1 B',
    ]);
  });

  it('needs no turn when the edge bead is a gap: the row ends a stitch early', () => {
    const shaped = wordChart(
      grid([
        [0, 0, 0],
        [0, 0, E],
      ]),
      3,
      2,
      'columns',
    );
    expect(formatWordChartRow(shaped[1])).toBe('Row 3 (L→R): 1 A, 1 skip');
    expect(shaped[1].turn).toBeUndefined();
  });

  it('works the figure-8 at the first turn made, even when row 3 skipped its edge bead', () => {
    const shaped = wordChart(
      grid([
        [0, 0, 0],
        [0, 0, E],
        [0, 0, 0],
        [0, 0, 0],
      ]),
      3,
      4,
      'columns',
    );
    expect(shaped.map((r) => r.turn ?? null)).toEqual([
      null,
      null,
      null,
      'figure-8',
      null,
      'modified',
      null,
    ]);
  });

  it('turns only at the right edge, never on the left (left edge is a gap)', () => {
    const shaped = wordChart(
      grid([
        [0, 0, 0],
        [E, 0, 0],
      ]),
      3,
      2,
      'columns',
    );
    expect(formatWordChartRow(shaped[1])).toBe('Row 3 (L→R): 1 skip, 1 A, then figure-8 turn');
  });

  it('even counts never turn this way', () => {
    const even = wordChart(
      grid([
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]),
      4,
      2,
      'columns',
    );
    expect(even.some((r) => r.turn)).toBe(false);
  });

  it('says which kind of peyote it is, where to start and how to turn', () => {
    expect(peyoteIntro(6)).toMatch(/^Flat even-count peyote/);
    expect(peyoteIntro(6)).toContain('right to left');
    expect(peyoteIntro(6)).toMatch(/turning at each edge\.$/);
    expect(peyoteIntro(5)).toMatch(/^Flat odd-count peyote \(5 beads across\)/);
    expect(peyoteIntro(5)).toContain("the last bead strung is the chart's top-left bead");
    expect(peyoteIntro(5)).toContain(
      'Rows worked L→R (3, 5, 7...) have 3 beads and end at the right edge',
    );
    expect(peyoteIntro(5)).toContain('figure-8 turn the first time (after row 3)');
    expect(peyoteIntro(5)).toContain('Rows worked R→L have 2 beads and turn at the left edge');
    expect(peyoteIntro(5, { ascii: true })).toContain('Rows worked L-R (3, 5, 7...) have 3 beads');
    expect(ODD_COUNT_TURNS['figure-8']).toMatch(/^Figure-8 turn \(first turn only/);
    expect(ODD_COUNT_TURNS['figure-8']).toContain('right edge');
    expect(ODD_COUNT_TURNS.modified).toMatch(/thread loop/);
    expect(ODD_COUNT_TURNS.modified).toContain('right edge');
  });
});

describe('wordChart: brick stitch', () => {
  it('reads each row in turn, the ladder row left to right, then back and forth', () => {
    const chart = wordChart(
      grid([
        [0, 0, 1],
        [1, 2, 2],
        [0, 1, 0],
      ]),
      3,
      3,
      'rows',
    );
    expect(chart.map((r) => formatWordChartRow(r))).toEqual([
      'Row 1 (L→R): 2 A, 1 B',
      'Row 2 (R→L): 2 C, 1 B',
      'Row 3 (L→R): 1 A, 1 B, 1 A',
    ]);
    expect(chart.some((r) => r.strung)).toBe(false);
  });

  it('is empty for an empty grid', () => {
    expect(wordChart([], 0, 0, 'rows')).toEqual([]);
  });
});

describe('wordChart: loom', () => {
  it('reads every row left to right, one line per weft pass', () => {
    const rows = wordChart(
      grid([
        [0, 0, 1],
        [1, E, 2],
      ]),
      3,
      2,
      'loom',
    );
    expect(rows.map((r) => formatWordChartRow(r))).toEqual([
      'Row 1 (L→R): 2 A, 1 B',
      'Row 2 (L→R): 1 B, 1 skip, 1 C',
    ]);
    expect(rows.map((r) => r.beads)).toEqual([3, 2]);
    expect(rows.every((r) => !r.strung && !r.turn)).toBe(true);
  });

  it('needs one more warp thread than beads across', () => {
    expect(loomWarpThreads(20)).toBe(21);
    expect(loomWarpThreads(0)).toBe(0);
    expect(loomIntro(20)).toContain('21 warp threads');
  });
});
