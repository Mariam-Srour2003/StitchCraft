import { confettiMap } from './confetti';
import { isStrayStitch, removeStrayStitches } from './stray-stitches';

const rows = (lines: string[]) =>
  lines.map((line) => Int16Array.from([...line].map((c) => (c === '.' ? -1 : Number(c)))));
const lonePoints = (map: ReturnType<typeof confettiMap>) => {
  const points: string[] = [];
  for (let i = 0; i < map.lone.length; i++) {
    if (map.lone[i]) points.push(`${i % map.width},${Math.floor(i / map.width)}`);
  }
  return points;
};

describe('confettiMap', () => {
  it('flags lone stitches in corners, on edges and in the middle', () => {
    const grid = rows([
      '10002', //
      '00000',
      '30400',
      '00000',
      '50006',
    ]);
    const map = confettiMap(grid, 5, 5);
    expect(lonePoints(map)).toEqual(['0,0', '4,0', '0,2', '2,2', '0,4', '4,4']);
    expect(map.count).toBe(6);
    expect(map.stitches).toBe(25);
    expect(map.share).toBeCloseTo(6 / 25);
  });

  it('does not flag stitches with a same-colour neighbour, diagonals included', () => {
    const map = confettiMap(rows(['100', '010', '001']), 3, 3);
    expect(map.count).toBe(0);
    expect(map.worst).toEqual([]);
  });

  it('never counts empty cells, and a stitch with only empty neighbours is not confetti', () => {
    const map = confettiMap(rows(['...', '.3.', '...']), 3, 3);
    expect(map.count).toBe(0);
    expect(map.stitches).toBe(1);
    expect(confettiMap(rows(['...', '...']), 3, 2)).toMatchObject({
      count: 0,
      stitches: 0,
      share: 0,
    });
  });

  it('agrees with the Tidy clean-up: confetti is exactly what it recolours', () => {
    const grid = rows(['0120', '0.30', '4004', '0105']);
    const map = confettiMap(grid, 4, 4);
    expect(map.count).toBe(removeStrayStitches(grid).changed);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        expect(map.lone[y * 4 + x] === 1).toBe(isStrayStitch(grid, x, y));
      }
    }
  });

  it('measures density per block, partial edge blocks against the cells they have', () => {
    // 12x11 with blocks of 5: 3x3 blocks, the right column 2 wide, the bottom row 1 tall.
    const lines = Array.from({ length: 11 }, () => '0'.repeat(12).split(''));
    lines[1][1] = '1'; // block (0,0)
    lines[2][11] = '2'; // block (2,0), 2 wide
    lines[10][11] = '3'; // block (2,2), 2x1
    const map = confettiMap(rows(lines.map((l) => l.join(''))), 12, 11, 5);
    expect(map.blockColumns).toBe(3);
    expect(map.blockRows).toBe(3);
    expect(map.blocks).toHaveLength(9);
    expect(map.blocks[0]).toMatchObject({
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      count: 1,
      stitches: 25,
    });
    expect(map.blocks[0].density).toBeCloseTo(1 / 25);
    expect(map.blocks[2]).toMatchObject({
      x: 10,
      y: 0,
      width: 2,
      height: 5,
      count: 1,
      stitches: 10,
    });
    expect(map.blocks[2].density).toBeCloseTo(1 / 10);
    expect(map.blocks[8]).toMatchObject({
      x: 10,
      y: 10,
      width: 2,
      height: 1,
      count: 1,
      stitches: 2,
    });
    expect(map.blocks[8].density).toBeCloseTo(1 / 2);
    expect(map.blocks[4]).toMatchObject({ count: 0, density: 0 });
  });

  it('gives empty blocks a density of 0', () => {
    const map = confettiMap(rows(['....', '....']), 4, 2, 2);
    expect(map.blocks.map((b) => b.density)).toEqual([0, 0]);
  });

  it('orders the worst blocks: most lone stitches, then highest density, then reading order', () => {
    // 14x4 grid of 0s in blocks of 4: columns 0-3, 4-7, 8-11 and a partial 12-13.
    // Every other digit is a different colour, so each one is a lone stitch.
    const lines = Array.from({ length: 4 }, () => '0'.repeat(14).split(''));
    const put = (x: number, y: number, c: string) => (lines[y][x] = c);
    put(0, 0, '1'); // block 0: 2 lone of 16 stitches
    put(2, 2, '2');
    put(6, 0, '3'); // block 1: 2 lone of 16
    put(6, 2, '4');
    put(8, 0, '5'); // block 2: 3 lone
    put(10, 0, '6');
    put(10, 2, '7');
    put(12, 0, '8'); // block 3: 2 lone of 8 stitches - denser than blocks 0 and 1
    put(12, 2, '9');
    const map = confettiMap(rows(lines.map((l) => l.join(''))), 14, 4, 4);
    expect(map.worst.map((b) => [b.x, b.y, b.count])).toEqual([
      [8, 0, 3],
      [12, 0, 2],
      [0, 0, 2],
      [4, 0, 2],
    ]);
  });

  it('caps the worst list at 5', () => {
    const lines = Array.from({ length: 3 }, () => '0'.repeat(30).split(''));
    for (let x = 1; x < 30; x += 3) lines[1][x] = '1';
    const map = confettiMap(rows(lines.map((l) => l.join(''))), 30, 3, 3);
    expect(map.count).toBe(10);
    expect(map.worst).toHaveLength(5);
    expect(map.worst.map((b) => b.x)).toEqual([0, 3, 6, 9, 12]);
  });

  it('handles an empty grid', () => {
    expect(confettiMap([], 0, 0)).toMatchObject({ count: 0, blocks: [], worst: [], share: 0 });
  });

  it('stays fast on a 300x300 pattern', () => {
    // Worst realistic case: a noisy photo conversion with lots of colours.
    let seed = 1;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const grid = Array.from({ length: 300 }, () =>
      Int16Array.from({ length: 300 }, () => Math.floor(random() * 12)),
    );
    confettiMap(grid, 300, 300); // warm up the JIT
    const runs = 10;
    const start = performance.now();
    for (let i = 0; i < runs; i++) confettiMap(grid, 300, 300);
    const perRun = (performance.now() - start) / runs;
    // Typically a few ms; the bound is generous so slow CI machines don't flake.
    expect(perRun).toBeLessThan(100);
  });
});
