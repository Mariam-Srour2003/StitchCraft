import type { EmbroideryCommand, EmbroideryPlan } from './stitch-plan';

/**
 * Writers for two widely read machine embroidery formats. Neither stores
 * thread colours, which is why the export also writes a thread list.
 *
 * Both store relative moves with a maximum length per record, so longer
 * moves are split into equal steps (stitches into several stitches, jumps
 * into several jumps).
 */

/** Largest move one DST record holds, in 0.1 mm (each axis). */
export const DST_MAX_MOVE = 121;
/** Largest move one EXP record holds, in 0.1 mm (each axis). */
export const EXP_MAX_MOVE = 127;

type Move = { kind: 'stitch' | 'jump'; dx: number; dy: number } | { kind: 'color-change' };

/** Relative moves from the origin, each within ±max on both axes. */
export function toMoves(commands: readonly EmbroideryCommand[], max: number): Move[] {
  const moves: Move[] = [];
  let x = 0;
  let y = 0;
  for (const command of commands) {
    if (command.kind === 'color-change') {
      moves.push({ kind: 'color-change' });
      continue;
    }
    const dx = command.x - x;
    const dy = command.y - y;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / max));
    let px = 0;
    let py = 0;
    for (let i = 1; i <= steps; i++) {
      const nx = Math.round((dx * i) / steps);
      const ny = Math.round((dy * i) / steps);
      moves.push({ kind: command.kind, dx: nx - px, dy: ny - py });
      px = nx;
      py = ny;
    }
    x = command.x;
    y = command.y;
  }
  return moves;
}

/** Bounds of all needle positions, in 0.1 mm, y downwards. */
export function extents(commands: readonly EmbroideryCommand[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const c of commands) {
    if (c.kind === 'color-change') continue;
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }
  return { minX, maxX, minY, maxY };
}

/**
 * One DST record: dx and dy in -121..121 written as sums of ±1, ±3, ±9,
 * ±27 and ±81 (balanced ternary) spread over three bytes, plus the jump
 * and colour-change flags. DST counts y upwards, so the chart's y is
 * negated. Bit layout as documented for the Tajima format.
 */
export function encodeDstRecord(
  dx: number,
  dy: number,
  kind: 'stitch' | 'jump' | 'color-change',
): Uint8Array {
  if (Math.abs(dx) > DST_MAX_MOVE || Math.abs(dy) > DST_MAX_MOVE) {
    throw new RangeError(`DST move out of range: ${dx}, ${dy}`);
  }
  let b0 = 0;
  let b1 = 0;
  let b2 = 0b11;
  if (kind === 'jump') b2 |= 0x80;
  if (kind === 'color-change') b2 |= 0xc0;
  let x = dx;
  let y = -dy;
  // [value, byte, bit for +, bit for -] for x then y, largest first.
  const place = (v: number, size: number, set: (plus: boolean) => void): number => {
    if (v > (size - 1) / 2) {
      set(true);
      return v - size;
    }
    if (v < -(size - 1) / 2) {
      set(false);
      return v + size;
    }
    return v;
  };
  x = place(x, 81, (p) => (b2 |= p ? 1 << 2 : 1 << 3));
  x = place(x, 27, (p) => (b1 |= p ? 1 << 2 : 1 << 3));
  x = place(x, 9, (p) => (b0 |= p ? 1 << 2 : 1 << 3));
  x = place(x, 3, (p) => (b1 |= p ? 1 << 0 : 1 << 1));
  x = place(x, 1, (p) => (b0 |= p ? 1 << 0 : 1 << 1));
  y = place(y, 81, (p) => (b2 |= p ? 1 << 5 : 1 << 4));
  y = place(y, 27, (p) => (b1 |= p ? 1 << 5 : 1 << 4));
  y = place(y, 9, (p) => (b0 |= p ? 1 << 5 : 1 << 4));
  y = place(y, 3, (p) => (b1 |= p ? 1 << 7 : 1 << 6));
  y = place(y, 1, (p) => (b0 |= p ? 1 << 7 : 1 << 6));
  if (x !== 0 || y !== 0) throw new Error('DST encoding left a remainder');
  return Uint8Array.of(b0, b1, b2);
}

/** Tajima DST: a 512-byte text header, 3-byte records, and an end record. */
export function writeDst(plan: EmbroideryPlan, label: string): Uint8Array {
  const moves = toMoves(plan.commands, DST_MAX_MOVE);
  const { minX, maxX, minY, maxY } = extents(plan.commands);
  const colorChanges = moves.filter((m) => m.kind === 'color-change').length;
  const name = label
    .replace(/[^\x20-\x7e]/g, '')
    .slice(0, 16)
    .padEnd(16, ' ');
  const pad = (n: number, width: number) => String(Math.abs(n)).padStart(width, ' ');
  const header =
    `LA:${name}\r` +
    `ST:${pad(moves.length, 7)}\r` +
    `CO:${pad(colorChanges, 3)}\r` +
    // DST's +Y is up, so the chart's lowest y (top edge) is the +Y extent.
    `+X:${pad(maxX, 5)}\r-X:${pad(minX, 5)}\r+Y:${pad(minY, 5)}\r-Y:${pad(maxY, 5)}\r` +
    `AX:+${pad(0, 5)}\rAY:+${pad(0, 5)}\rMX:+${pad(0, 5)}\rMY:+${pad(0, 5)}\r` +
    `PD:******\r\x1a`;
  const out = new Uint8Array(512 + moves.length * 3 + 3);
  out.fill(0x20, 0, 512);
  for (let i = 0; i < header.length; i++) out[i] = header.charCodeAt(i);
  let p = 512;
  for (const m of moves) {
    out.set(
      m.kind === 'color-change'
        ? encodeDstRecord(0, 0, 'color-change')
        : encodeDstRecord(m.dx, m.dy, m.kind),
      p,
    );
    p += 3;
  }
  out.set([0x00, 0x00, 0xf3], p);
  return out;
}

/**
 * Melco EXP: 2 signed bytes (dx, dy with y upwards) per stitch; a jump is
 * 0x80 0x04 then the move, a colour change 0x80 0x01 0x00 0x00.
 */
export function writeExp(plan: EmbroideryPlan): Uint8Array {
  const moves = toMoves(plan.commands, EXP_MAX_MOVE);
  const bytes: number[] = [];
  const s8 = (n: number) => (n < 0 ? n + 256 : n);
  for (const m of moves) {
    if (m.kind === 'color-change') bytes.push(0x80, 0x01, 0x00, 0x00);
    else if (m.kind === 'jump') bytes.push(0x80, 0x04, s8(m.dx), s8(-m.dy));
    else bytes.push(s8(m.dx), s8(-m.dy));
  }
  return Uint8Array.from(bytes);
}
