import type { Bead3dSpec } from '@hobbygrid/types';

import {
  boxWallHeight,
  buildBead3dPieces,
  chimneyColumn,
  chimneySize,
  type FlatPiece,
  FUSED_PIECE_THICKNESS_BEADS as T,
  gableRise,
  slotColumn,
} from './templates';

/**
 * Where each copy of each piece goes in the finished build, for the 3D
 * preview and the geometry tests.
 *
 * Coordinates are in beads, oriented like CSS 3D: x to the right, y *down*,
 * z towards the viewer. The build stands on y = 0 (so up is negative y), its
 * left side at x = 0 and its back at z = 0.
 *
 * A placement maps chart column u and row v to the point
 * `origin + u * uAxis + v * vAxis` on the piece's outer face; `normal` points
 * out of the build, and the piece's other face is one thickness behind
 * (origin - normal). When `normal` equals uAxis x vAxis the outer face shows
 * the chart as drawn; otherwise it shows the other side of the fused piece
 * (the chart mirrored), as for the second chimney side.
 */
export type Vec3 = readonly [number, number, number];

export interface PiecePlacement {
  pieceId: string;
  /** Which copy of the piece (0-based). */
  copy: number;
  /** Short name of where it goes, e.g. 'front'. */
  position: string;
  origin: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
  normal: Vec3;
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function place(
  pieceId: string,
  copy: number,
  position: string,
  origin: Vec3,
  uAxis: Vec3,
  vAxis: Vec3,
  normal: Vec3 = cross(uAxis, vAxis),
): PiecePlacement {
  return { pieceId, copy, position, origin, uAxis, vAxis, normal };
}

export function bead3dPlacements(spec: Bead3dSpec): PiecePlacement[] {
  switch (spec.templateId) {
    case 'box': {
      const { width: W, depth: D, height: H, lid } = spec.params;
      const top = -(T + boxWallHeight(spec.params));
      const list = [
        place('base', 0, 'bottom', [0, 0, D], X, neg(Z)),
        place('wall-a', 0, 'front', [0, top, D], X, Y),
        place('wall-a', 1, 'back', [W, top, 0], neg(X), Y),
        place('wall-b', 0, 'left', [0, top, T], Z, Y),
        place('wall-b', 1, 'right', [W, top, D - T], neg(Z), Y),
      ];
      if (lid) {
        list.push(
          place('lid', 0, 'top', [0, -H, 0], X, Z),
          place('lid-lip', 0, 'under the lid', [T, -H + 2 * T, D - T], X, neg(Z)),
        );
      }
      return list;
    }
    case 'house': {
      const { width: W, depth: D, wallHeight: H, chimney } = spec.params;
      const gableTop = -(H + gableRise(W));
      const r = Math.SQRT1_2;
      // Inner faces of the roof panels meet at the apex, on the 45-degree
      // line through the gable steps' outer corners.
      const apex: Vec3 = [W / 2, -H - W / 2, 0];
      const list = [
        place('front', 0, 'front', [0, gableTop, D], X, Y),
        place('back', 0, 'back', [W, gableTop, 0], neg(X), Y),
        place('side', 0, 'left', [0, -H, T], Z, Y),
        place('side', 1, 'right', [W, -H, D - T], neg(Z), Y),
        // A's ridge end is one thickness past the apex (along its slope) and
        // its outer face one thickness above: apex + (r, -r) + (-r, -r).
        place('roof-a', 0, 'left slope', [apex[0], apex[1] - 2 * r * T, -1], Z, [-r, r, 0]),
        // B's ridge end butts under A: its outer face starts one thickness out from the apex.
        place('roof-b', 0, 'right slope', [apex[0] + r * T, apex[1] - r * T, D + 1], neg(Z), [
          r,
          r,
          0,
        ]),
      ];
      if (chimney) {
        const c = chimneySize(W);
        const xc = chimneyColumn(W);
        const zc = Math.floor((D - c) / 2);
        // Height of roof B's outer face above the ground at x (on the right slope).
        const roofAt = (x: number) => H + W + Math.SQRT2 * T - x;
        const top = -(roofAt(xc) + c);
        list.push(
          place('chimney-side', 0, 'chimney front', [xc, top, zc + c], X, Y),
          // Same piece turned to face the back: its other face shows, so the tall end stays downhill.
          place('chimney-side', 1, 'chimney back', [xc, top, zc], X, Y, neg(Z)),
          place('chimney-uphill', 0, 'chimney, ridge side', [xc, top, zc + T], Z, Y),
          place('chimney-downhill', 0, 'chimney, eave side', [xc + c, top, zc + c - T], neg(Z), Y),
        );
      }
      return list;
    }
    case 'ornament': {
      const { width: W, depth: D, height: H } = spec.params;
      const frontSlot = slotColumn(W);
      const crossSlot = slotColumn(D);
      return [
        place('front-panel', 0, 'front', [0, -H, D - crossSlot], X, Y),
        place('cross-panel', 0, 'across', [frontSlot + T, -H, D], neg(Z), Y),
      ];
    }
  }
}

/**
 * The unit cube each bead of an axis-aligned placement fills, as "x,y,z" of
 * its minimum corner. Used to check that pieces fit without overlapping.
 */
export function placementVoxels(piece: FlatPiece, placement: PiecePlacement): string[] {
  const keys: string[] = [];
  const { origin: o, uAxis: u, vAxis: v, normal: n } = placement;
  for (let row = 0; row < piece.height; row++) {
    for (let col = 0; col < piece.width; col++) {
      if (!piece.mask[row][col]) continue;
      const c = [0, 1, 2].map(
        (k) => o[k] + (col + 0.5) * u[k] + (row + 0.5) * v[k] - 0.5 * T * n[k],
      );
      keys.push(c.map((value) => Math.floor(value + 1e-9)).join(','));
    }
  }
  return keys;
}

/** Axis-aligned bounds of every placed piece (both faces), for framing the preview. */
export function placementBounds(spec: Bead3dSpec): { min: Vec3; max: Vec3 } {
  const pieces = new Map(buildBead3dPieces(spec).map((p) => [p.id, p]));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const pl of bead3dPlacements(spec)) {
    const piece = pieces.get(pl.pieceId);
    if (!piece) continue;
    for (const [a, b, t] of [
      [0, 0, 0],
      [piece.width, 0, 0],
      [0, piece.height, 0],
      [piece.width, piece.height, 0],
      [0, 0, T],
      [piece.width, piece.height, T],
    ]) {
      for (let k = 0; k < 3; k++) {
        const value = pl.origin[k] + a * pl.uAxis[k] + b * pl.vAxis[k] - t * pl.normal[k];
        min[k] = Math.min(min[k], value);
        max[k] = Math.max(max[k], value);
      }
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
}
