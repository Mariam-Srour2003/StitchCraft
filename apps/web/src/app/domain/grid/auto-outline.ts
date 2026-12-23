import { ciede2000, srgbToLab } from '@hobbygrid/color';
import type { Backstitch, Lab, Rgb } from '@hobbygrid/types';

import { sameLine } from './backstitch';

/** How readily an edge between two colours gets an outline. */
export type OutlineStrength = 'strong' | 'all';

export interface OutlineOptions {
  /** Palette index of the outline thread. */
  paletteIndex: number;
  /** 'strong': only edges between clearly different colours (ΔE ≥ 25); 'all': ΔE ≥ 10. */
  strength: OutlineStrength;
  /** Also outline where stitches meet bare fabric. */
  againstFabric: boolean;
}

const MIN_DELTA_E: Record<OutlineStrength, number> = { strong: 25, all: 10 };

/**
 * Backstitch along the edges between shapes, the way designers outline a
 * motif in a dark thread:
 * - an edge gets a line when the colours on its two sides differ by at least
 *   the chosen ΔE (or one side is bare fabric, if asked);
 * - edges touching a lone stitch (no same-colour neighbour) are left out, so
 *   photo "confetti" doesn't turn into a scribble;
 * - unit edges are joined into the longest straight runs, so the chart has
 *   one line per run rather than one per square.
 * Lines already in the pattern are kept and not duplicated.
 */
export function outlineBackstitches(
  grid: readonly ArrayLike<number>[],
  palette: readonly { color: { rgb: Rgb } }[],
  existing: readonly Backstitch[],
  options: OutlineOptions,
): Backstitch[] {
  const height = grid.length;
  const width = height > 0 ? grid[0].length : 0;
  const labs: Lab[] = palette.map((p) => srgbToLab(p.color.rgb));
  const threshold = MIN_DELTA_E[options.strength];
  const differs = new Map<number, boolean>();
  // Outside the chart counts as fabric only for a motif on bare fabric; a
  // fully stitched picture doesn't get a frame.
  let hasFabric = false;
  for (const row of grid) {
    for (let x = 0; x < row.length && !hasFabric; x++) if (row[x] < 0) hasFabric = true;
  }
  const OUTSIDE = hasFabric ? -1 : -2;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? OUTSIDE : grid[y][x];

  const lone = (x: number, y: number) => {
    const c = at(x, y);
    return (
      c >= 0 && at(x - 1, y) !== c && at(x + 1, y) !== c && at(x, y - 1) !== c && at(x, y + 1) !== c
    );
  };

  /** Does the edge between cell a (ax, ay) and cell b (bx, by) get a line? */
  const edge = (ax: number, ay: number, bx: number, by: number) => {
    const a = at(ax, ay);
    const b = at(bx, by);
    if (a === b || a === -2 || b === -2) return false;
    if (a < 0 || b < 0) {
      if (!options.againstFabric) return false;
      return !(a >= 0 ? lone(ax, ay) : lone(bx, by));
    }
    if (lone(ax, ay) || lone(bx, by)) return false;
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    let result = differs.get(key);
    if (result === undefined) {
      result =
        a >= labs.length || b >= labs.length ? false : ciede2000(labs[a], labs[b]) >= threshold;
      differs.set(key, result);
    }
    return result;
  };

  const lines: Backstitch[] = [];
  const paletteIndex = options.paletteIndex;
  // Horizontal edges: the line y between rows y-1 and y, runs along x.
  for (let y = 0; y <= height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && edge(x, y - 1, x, y);
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        lines.push({ x1: start, y1: y, x2: x, y2: y, paletteIndex });
        start = -1;
      }
    }
  }
  // Vertical edges: the line x between columns x-1 and x, runs along y.
  for (let x = 0; x <= width; x++) {
    let start = -1;
    for (let y = 0; y <= height; y++) {
      const on = y < height && edge(x - 1, y, x, y);
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        lines.push({ x1: x, y1: start, x2: x, y2: y, paletteIndex });
        start = -1;
      }
    }
  }
  return [...existing, ...lines.filter((line) => !existing.some((l) => sameLine(l, line)))];
}

/** The darkest colour in the palette (lowest lightness), the usual outline thread. */
export function darkestColor(palette: readonly { color: { rgb: Rgb } }[]): number {
  let best = -1;
  let bestL = Infinity;
  palette.forEach((p, i) => {
    const l = srgbToLab(p.color.rgb).l;
    if (l < bestL) {
      bestL = l;
      best = i;
    }
  });
  return best;
}
