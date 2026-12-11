import { encodeGrid } from '@hobbygrid/types';

import {
  DST_MAX_MOVE,
  encodeDstRecord,
  EXP_MAX_MOVE,
  toMoves,
  writeDst,
  writeExp,
} from './formats';
import { cellSizeForFabricCount, planCrossStitches, stitchedLength } from './stitch-plan';

/** Reads one DST record back (the inverse of the documented bit layout). */
function decodeDstRecord(
  b0: number,
  b1: number,
  b2: number,
): { dx: number; dy: number; flags: number } {
  const bit = (b: number, n: number) => (b >> n) & 1;
  const dx =
    bit(b0, 0) -
    bit(b0, 1) +
    9 * (bit(b0, 2) - bit(b0, 3)) +
    3 * (bit(b1, 0) - bit(b1, 1)) +
    27 * (bit(b1, 2) - bit(b1, 3)) +
    81 * (bit(b2, 2) - bit(b2, 3));
  const up =
    bit(b0, 7) -
    bit(b0, 6) +
    9 * (bit(b0, 5) - bit(b0, 4)) +
    3 * (bit(b1, 7) - bit(b1, 6)) +
    27 * (bit(b1, 5) - bit(b1, 4)) +
    81 * (bit(b2, 5) - bit(b2, 4));
  return { dx, dy: 0 - up || 0, flags: b2 & 0xc0 };
}

/** Replays a DST file into absolute positions (y downwards) per kind. */
function readDst(bytes: Uint8Array): {
  header: string;
  points: Array<{ kind: string; x: number; y: number }>;
} {
  const header = String.fromCharCode(...bytes.slice(0, 512));
  const points: Array<{ kind: string; x: number; y: number }> = [];
  let x = 0;
  let y = 0;
  for (let p = 512; p + 3 <= bytes.length; p += 3) {
    const [b0, b1, b2] = [bytes[p], bytes[p + 1], bytes[p + 2]];
    if (b0 === 0 && b1 === 0 && b2 === 0xf3) break;
    const r = decodeDstRecord(b0, b1, b2);
    x += r.dx;
    y += r.dy;
    points.push({
      kind: r.flags === 0xc0 ? 'color-change' : r.flags === 0x80 ? 'jump' : 'stitch',
      x,
      y,
    });
  }
  return { header, points };
}

describe('DST records', () => {
  it('encodes every move from -121 to 121 on both axes and decodes it back', () => {
    for (let dx = -DST_MAX_MOVE; dx <= DST_MAX_MOVE; dx += 7) {
      for (let dy = -DST_MAX_MOVE; dy <= DST_MAX_MOVE; dy += 11) {
        const [b0, b1, b2] = encodeDstRecord(dx, dy, 'stitch');
        expect(decodeDstRecord(b0, b1, b2)).toEqual({ dx, dy, flags: 0 });
      }
    }
  });

  it('matches known records: +1 x, +1 up, jumps and colour changes', () => {
    expect(Array.from(encodeDstRecord(1, 0, 'stitch'))).toEqual([0x01, 0x00, 0x03]);
    // y is downwards in the chart, so dy = -1 is one step up: bit 7 of byte 0.
    expect(Array.from(encodeDstRecord(0, -1, 'stitch'))).toEqual([0x80, 0x00, 0x03]);
    expect(Array.from(encodeDstRecord(121, 0, 'jump'))).toEqual([0x05, 0x05, 0x87]);
    expect(Array.from(encodeDstRecord(0, 0, 'color-change'))).toEqual([0x00, 0x00, 0xc3]);
  });

  it('refuses moves a record cannot hold', () => {
    expect(() => encodeDstRecord(122, 0, 'stitch')).toThrow(RangeError);
  });
});

describe('planCrossStitches', () => {
  // Row 0: A A .   Row 1: . B A
  const input = {
    width: 3,
    height: 2,
    grid: encodeGrid([
      [0, 0, null],
      [null, 1, 0],
    ]),
  };

  it('sews one block per used colour, in palette order, with a thread change between', () => {
    const plan = planCrossStitches(input, 20);
    expect(plan.blocks).toEqual([
      { paletteIndex: 0, cells: 3 },
      { paletteIndex: 1, cells: 1 },
    ]);
    expect(plan.commands.filter((c) => c.kind === 'color-change')).toHaveLength(1);
    expect(plan.width).toBe(60);
    expect(plan.height).toBe(40);
  });

  it('lays both legs of every cross: / going right, \\ coming back', () => {
    const plan = planCrossStitches({ width: 2, height: 1, grid: encodeGrid([[0, 0]]) }, 10);
    expect(plan.commands).toEqual([
      { kind: 'jump', x: 0, y: 10 },
      { kind: 'stitch', x: 10, y: 0 },
      { kind: 'stitch', x: 10, y: 10 },
      { kind: 'stitch', x: 20, y: 0 },
      { kind: 'stitch', x: 20, y: 10 },
      { kind: 'stitch', x: 10, y: 0 },
      { kind: 'stitch', x: 10, y: 10 },
      { kind: 'stitch', x: 0, y: 0 },
      { kind: 'stitch', x: 0, y: 10 },
    ]);
  });

  it('covers every cell with both diagonals and nothing else diagonal', () => {
    const s = 10;
    const plan = planCrossStitches(input, s);
    const diagonals = new Set<string>();
    let x = 0;
    let y = 0;
    for (const c of plan.commands) {
      if (c.kind === 'color-change') continue;
      if (c.kind === 'stitch' && c.x !== x && c.y !== y) {
        const cell = `${Math.min(x, c.x) / s},${Math.min(y, c.y) / s}`;
        const leg = (c.x - x) * (c.y - y) < 0 ? '/' : '\\';
        diagonals.add(`${cell}${leg}`);
      }
      x = c.x;
      y = c.y;
    }
    expect([...diagonals].sort()).toEqual(
      ['0,0/', '0,0\\', '1,0/', '1,0\\', '2,1/', '2,1\\', '1,1/', '1,1\\'].sort(),
    );
  });

  it('measures thread per block', () => {
    const plan = planCrossStitches({ width: 1, height: 1, grid: encodeGrid([[0]]) }, 10);
    // Two diagonals and two edge runs.
    expect(stitchedLength(plan)[0]).toBeCloseTo(2 * Math.SQRT2 * 10 + 20, 5);
  });

  it('turns fabric count into cell size in 0.1 mm', () => {
    expect(cellSizeForFabricCount(14)).toBe(18);
    expect(cellSizeForFabricCount(10)).toBe(25);
  });
});

describe('writers', () => {
  const plan = planCrossStitches(
    {
      width: 120,
      height: 2,
      grid: encodeGrid([Array(120).fill(0), [...Array(119).fill(null), 1]]),
    },
    25,
  );

  it('splits long moves into records within each format limit', () => {
    for (const [max] of [[DST_MAX_MOVE], [EXP_MAX_MOVE]]) {
      for (const m of toMoves(plan.commands, max)) {
        if (m.kind === 'color-change') continue;
        expect(Math.abs(m.dx)).toBeLessThanOrEqual(max);
        expect(Math.abs(m.dy)).toBeLessThanOrEqual(max);
      }
    }
  });

  it('writes a DST whose header and records replay to the planned positions', () => {
    const dst = writeDst(plan, 'Fox ✿ cushion');
    const { header, points } = readDst(dst);
    expect(header.startsWith('LA:Fox  cushion    \r')).toBe(true);
    expect(header).toContain('CO:  1\r');
    expect(header).toContain(`+X: ${String(3000).padStart(4, ' ')}\r`);
    expect(header).toContain('-Y:   50\r');
    expect(header.charCodeAt(header.indexOf('PD:******\r') + 10)).toBe(0x1a);
    expect(Array.from(dst.slice(-3))).toEqual([0x00, 0x00, 0xf3]);
    // Every planned position is reached exactly, in order.
    const planned = plan.commands.filter((c) => c.kind !== 'color-change');
    const reached = points.filter((p) => p.kind !== 'color-change');
    for (const target of planned) {
      const i = reached.findIndex((p) => p.x === target.x && p.y === target.y);
      expect(i).toBeGreaterThanOrEqual(0);
      reached.splice(0, i + 1);
    }
    expect(header).toContain(`ST:${String(points.length).padStart(7, ' ')}\r`);
  });

  it('writes EXP stitches, jumps and colour changes', () => {
    const tiny = planCrossStitches({ width: 2, height: 1, grid: encodeGrid([[0, 1]]) }, 10);
    const exp = Array.from(writeExp(tiny));
    // Jump to (0, 10): y is upwards in EXP, so dy = -10 → 0xF6.
    expect(exp.slice(0, 4)).toEqual([0x80, 0x04, 0x00, 0xf6]);
    // First stitch: +10 right, 10 up.
    expect(exp.slice(4, 6)).toEqual([0x0a, 0x0a]);
    expect(exp.join(',')).toContain([0x80, 0x01, 0x00, 0x00].join(','));
  });
});
