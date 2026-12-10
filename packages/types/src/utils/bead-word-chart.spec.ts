import { beadLetter, formatWordChartRow, wordChart } from './bead-word-chart';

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
