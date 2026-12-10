import { EMPTY_CELL } from '../models/grid';
import { type PeyoteTurn, type WordChartRow, wordChart } from './bead-word-chart';
import { cellShift, type CellLattice } from './offset-lattice';

/**
 * Follows a peyote word chart the way a beader does and checks the beads
 * land where the chart's lattice draws them.
 *
 * The physics of the even-count start (Fire Mountain Gems, Beadaholique,
 * BellaOnline tutorials): string rows 1 and 2 as one string, laid out in
 * the line's direction. Then "pick up a bead, skip the last bead strung,
 * go through the next": the skipped beads (the last strung, then every
 * other one back) are the raised ones, the beads passed through sit half a
 * bead lower, and each new bead stacks on a raised bead. From then on each
 * stitch puts a bead in the next gap and goes through the next up bead,
 * turning at the edges. Only the runs and directions of the chart are
 * used: which column a bead lands in is decided by the thread, not the chart.
 *
 * Odd-count: when a row's last bead goes into an edge column there is no up
 * bead beyond it, so the beader must make a locking turn there (figure-8
 * first, then the modified turn), which brings the thread back out of that
 * bead; the chart must mark exactly those rows. A gap there needs no turn.
 */
const lattice: CellLattice = { offset: 'columns', cellAspect: 1 };

interface Bead {
  depth: number;
  colour: number;
}

function beadsOf(row: WordChartRow): number[] {
  return row.runs.flatMap((run) => Array<number>(run.count).fill(run.paletteIndex));
}

interface Woven {
  columns: Bead[][];
  /** Worked rows (3, 5, ...) where the thread had nothing to stitch into, and the turn made. */
  turns: { row: number; turn: PeyoteTurn }[];
}

function weave(chart: WordChartRow[], width: number): Woven {
  const columns: Bead[][] = Array.from({ length: width }, () => []);
  const turns: Woven['turns'] = [];
  const [start, ...rest] = chart;
  expect(start.strung).toBe(true);
  expect(start.turn).toBeUndefined();
  const strung = beadsOf(start);
  expect(strung).toHaveLength(width);
  // Lay the strung beads out in the line's direction.
  const colOf = (i: number) => (start.direction === 'ltr' ? i : width - 1 - i);
  strung.forEach((colour, i) => {
    // Counting back from the last bead strung: 0, 2, 4, ... are skipped (raised).
    const raised = (width - 1 - i) % 2 === 0;
    columns[colOf(i)].push({ depth: raised ? 0 : 0.5, colour });
  });
  // The thread leaves the last strung bead, at an edge, heading inwards; the
  // first bead of row 3 stacks on that (skipped, raised) bead.
  let into = colOf(width - 1);
  let d = into === 0 ? 1 : -1;
  for (const row of rest) {
    expect(row.direction).toBe(d === 1 ? 'ltr' : 'rtl');
    const beads = beadsOf(row);
    let next = into;
    let lockAt: number | undefined;
    beads.forEach((colour, i) => {
      const col = into + 2 * i * d;
      expect(col).toBeGreaterThanOrEqual(0);
      expect(col).toBeLessThan(width);
      const stack = columns[col];
      const depth = stack[stack.length - 1].depth + 1;
      const through = col + d;
      if (through >= 0 && through < width) {
        // The bead gone through must be the up bead: half a bead above the new one.
        const up = columns[through];
        expect(up[up.length - 1].depth).toBe(depth - 0.5);
        // Turning after going through an edge bead: the next bead stacks on it.
        next = through;
      } else {
        // Past the edge: nothing to stitch into. Only the row's last bead can be here.
        expect(i).toBe(beads.length - 1);
        // A real bead needs a locking turn; it brings the thread back out of
        // that bead, so the next row starts one column in. A gap here means
        // the row really ended one stitch early, through that same column.
        if (colour !== EMPTY_CELL) lockAt = row.rows[0];
        next = col - d;
      }
      stack.push({ depth, colour });
    });
    if (lockAt === undefined) {
      expect(row.turn).toBeUndefined();
    } else {
      const turn: PeyoteTurn = turns.length === 0 ? 'figure-8' : 'modified';
      expect(row.turn).toBe(turn);
      turns.push({ row: lockAt, turn });
    }
    into = next;
    d = -d;
  }
  return { columns, turns };
}

/** The chart as drawn: per column, each bead's top (in beads) and colour. */
function drawn(grid: Int16Array[], width: number, height: number): Bead[][] {
  return Array.from({ length: width }, (_, x) =>
    Array.from({ length: height }, (_, y) => ({
      depth: y + cellShift(lattice, x, y),
      colour: grid[y][x],
    })),
  );
}

/** Asymmetric, all-different colours, so a shift or mirror can't go unnoticed. */
function chartGrid(width: number, height: number): Int16Array[] {
  return Array.from({ length: height }, (_, y) =>
    Int16Array.from({ length: width }, (_, x) => y * width + x),
  );
}

describe('wordChart: even-count peyote, woven as written', () => {
  for (const width of [2, 4, 6, 10]) {
    for (const height of [1, 2, 3, 5]) {
      it(`${width} wide, ${height} tall: every bead lands where the chart draws it`, () => {
        const grid = chartGrid(width, height);
        const chart = wordChart(grid, width, height, 'columns');
        const woven = weave(chart, width);
        expect(woven.columns).toEqual(drawn(grid, width, height));
        expect(woven.turns).toEqual([]);
      });
    }
  }

  it('starts row 3 on a high column: the last bead strung is one the chart draws high', () => {
    const grid = chartGrid(6, 2);
    const [strung] = wordChart(grid, 6, 2, 'columns');
    const last = beadsOf(strung)[5];
    const x = grid[0].indexOf(last);
    expect(cellShift(lattice, x, 0)).toBe(0);
  });

  it('keeps gaps in the right column', () => {
    const grid = [Int16Array.from([0, EMPTY_CELL, 1, 2]), Int16Array.from([3, 4, EMPTY_CELL, 5])];
    const woven = weave(wordChart(grid, 4, 2, 'columns'), 4);
    expect(woven.columns).toEqual(drawn(grid, 4, 2));
  });
});

describe('wordChart: odd-count peyote, woven as written', () => {
  // Both edge columns are high. Rows 1&2 are strung right to left, so row 3
  // starts on the left and runs into columns 0, 2, ..., W-1: its last bead
  // is at the right edge with nothing beyond it to stitch into. Every L-R
  // row (3, 5, 7...) ends like that and must carry the turn; the R-L rows
  // end by going through column 0 and turn as in even-count.
  for (const width of [3, 5, 7, 9]) {
    for (const height of [1, 2, 3, 4, 6]) {
      it(`${width} wide, ${height} tall: every bead lands where the chart draws it`, () => {
        const grid = chartGrid(width, height);
        const chart = wordChart(grid, width, height, 'columns');
        const woven = weave(chart, width);
        expect(woven.columns).toEqual(drawn(grid, width, height));
        // Turns at the end of rows 3, 5, 7..., the figure-8 first.
        const expected = Array.from({ length: height - 1 }, (_, i) => ({
          row: 2 * i + 3,
          turn: i === 0 ? 'figure-8' : 'modified',
        }));
        expect(woven.turns).toEqual(expected);
        expect(chart.filter((r) => r.turn).map((r) => r.rows[0])).toEqual(
          expected.map((t) => t.row),
        );
        expect(chart.filter((r) => r.turn).every((r) => r.direction === 'ltr')).toBe(true);
      });
    }
  }

  /** All-distinct colours with gaps punched in at `holes` ([x, y]). */
  const withGaps = (width: number, height: number, holes: [number, number][]) => {
    const grid = chartGrid(width, height);
    for (const [x, y] of holes) grid[y][x] = EMPTY_CELL;
    return grid;
  };

  const shaped: {
    name: string;
    width: number;
    height: number;
    holes: [number, number][];
    turns: number[];
  }[] = [
    { name: 'right edge gap on row 3', width: 3, height: 4, holes: [[2, 1]], turns: [5, 7] },
    {
      name: 'right edge gaps on rows 3 and 7',
      width: 5,
      height: 5,
      holes: [
        [4, 1],
        [4, 3],
      ],
      turns: [5, 9],
    },
    {
      name: 'left edge gaps',
      width: 5,
      height: 4,
      holes: [
        [0, 1],
        [0, 2],
        [1, 3],
      ],
      turns: [3, 5, 7],
    },
    {
      name: 'gaps inside',
      width: 7,
      height: 4,
      holes: [
        [3, 0],
        [2, 1],
        [5, 2],
        [1, 3],
      ],
      turns: [3, 5, 7],
    },
    {
      name: 'gaps in the strung rows',
      width: 9,
      height: 3,
      holes: [
        [0, 0],
        [8, 0],
        [4, 0],
      ],
      turns: [3, 5],
    },
    {
      name: 'every right edge bead a gap',
      width: 7,
      height: 4,
      holes: [
        [6, 1],
        [6, 2],
        [6, 3],
      ],
      turns: [],
    },
  ];
  for (const { name, width, height, holes, turns } of shaped) {
    it(`keeps gaps in the right column and turns only where a bead ends the row: ${name}`, () => {
      const grid = withGaps(width, height, holes);
      const chart = wordChart(grid, width, height, 'columns');
      const woven = weave(chart, width);
      expect(woven.columns).toEqual(drawn(grid, width, height));
      expect(woven.turns.map((t) => t.row)).toEqual(turns);
      expect(woven.turns.map((t) => t.turn)).toEqual(
        turns.map((_, i) => (i === 0 ? 'figure-8' : 'modified')),
      );
    });
  }

  it('turns at the tail end: the right edge, where the first bead was strung', () => {
    const grid = chartGrid(5, 2);
    const [strung, row3] = wordChart(grid, 5, 2, 'columns');
    const first = beadsOf(strung)[0];
    expect(grid[0].indexOf(first)).toBe(4);
    const last = beadsOf(row3)[row3.beads - 1];
    expect(grid[1].indexOf(last)).toBe(4);
    expect(row3.turn).toBe('figure-8');
  });
});
