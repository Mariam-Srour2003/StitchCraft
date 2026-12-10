import { EMPTY_CELL } from '../models/grid';
import { type WordChartRow, wordChart } from './bead-word-chart';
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
 */
const lattice: CellLattice = { offset: 'columns', cellAspect: 1 };

interface Bead {
  depth: number;
  colour: number;
}

function beadsOf(row: WordChartRow): number[] {
  return row.runs.flatMap((run) => Array<number>(run.count).fill(run.paletteIndex));
}

function weave(chart: WordChartRow[], width: number): Bead[][] {
  const columns: Bead[][] = Array.from({ length: width }, () => []);
  const [start, ...rest] = chart;
  expect(start.strung).toBe(true);
  const strung = beadsOf(start);
  expect(strung).toHaveLength(width);
  // Lay the strung beads out in the line's direction.
  const colOf = (i: number) => (start.direction === 'ltr' ? i : width - 1 - i);
  strung.forEach((colour, i) => {
    // Counting back from the last bead strung: 0, 2, 4, ... are skipped (raised).
    const raised = (width - 1 - i) % 2 === 0;
    columns[colOf(i)].push({ depth: raised ? 0 : 0.5, colour });
  });
  // The thread leaves the last strung bead, at an edge, heading inwards.
  let edge = colOf(width - 1);
  for (const row of rest) {
    const d = edge === 0 ? 1 : -1;
    expect(row.direction).toBe(d === 1 ? 'ltr' : 'rtl');
    const beads = beadsOf(row);
    expect(beads).toHaveLength(width / 2);
    beads.forEach((colour, i) => {
      const into = edge + 2 * i * d;
      const through = into + d;
      const stack = columns[into];
      const depth = stack[stack.length - 1].depth + 1;
      // The bead gone through must be the up bead: half a bead above the new one.
      const up = columns[through];
      expect(up[up.length - 1].depth).toBe(depth - 0.5);
      stack.push({ depth, colour });
    });
    edge = edge + (width - 1) * d;
  }
  return columns;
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
        expect(woven).toEqual(drawn(grid, width, height));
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
    expect(woven).toEqual(drawn(grid, 4, 2));
  });
});
