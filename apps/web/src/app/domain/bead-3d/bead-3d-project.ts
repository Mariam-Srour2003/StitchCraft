import {
  bead3dMaterials,
  bead3dPlacements,
  type FlatPiece,
  placementBounds,
  type ProjectMaterials,
  type Vec3,
} from '@hobbygrid/color';
import type { Bead3dPieceMeta, Bead3dSpec, Pattern } from '@hobbygrid/types';
import { decodeGrid } from '@hobbygrid/types';

/** A piece pattern of a 3D project, with its place in the build. */
export interface PiecePattern {
  pattern: Pattern;
  piece: Bead3dPieceMeta;
}

/** The project's piece patterns in template order; patterns that aren't pieces are left out. */
export function piecePatternsOf(patterns: readonly Pattern[]): PiecePattern[] {
  return patterns
    .filter((p): p is Pattern & { meta: { piece3d: Bead3dPieceMeta } } => !!p.meta.piece3d)
    .map((pattern) => ({ pattern, piece: pattern.meta.piece3d }))
    .sort((a, b) => a.piece.order - b.piece.order);
}

/** Beads per colour for the whole build: each piece pattern counted as many times as it is made. */
export function projectMaterials(pieces: readonly PiecePattern[]): ProjectMaterials {
  return bead3dMaterials(
    pieces.map(({ pattern, piece }) => ({
      name: pattern.name,
      width: pattern.width,
      palette: pattern.palette,
      grid: pattern.grid,
      quantity: piece.quantity,
    })),
  );
}

/** What the preview draws for one piece: its cells as colours (null = no bead). */
export interface PreviewPiece {
  id: string;
  width: number;
  height: number;
  colors: (string | null)[][];
}

export function previewPieceFromPattern({ pattern, piece }: PiecePattern): PreviewPiece {
  const rows = decodeGrid(pattern.grid, pattern.width);
  return {
    id: piece.pieceId,
    width: pattern.width,
    height: pattern.height,
    colors: rows.map((row) =>
      Array.from(row, (cell) => (cell >= 0 ? (pattern.palette[cell]?.color.hex ?? null) : null)),
    ),
  };
}

/** A template piece in one colour, for previewing a build before it exists. */
export function previewPieceFromTemplate(piece: FlatPiece, hex: string): PreviewPiece {
  return {
    id: piece.id,
    width: piece.width,
    height: piece.height,
    colors: piece.mask.map((row) => row.map((cell) => (cell ? hex : null))),
  };
}

/** One drawn surface: a piece's outer or inner face, or one of its four edges. */
export interface PreviewFace {
  key: string;
  side: 'outer' | 'inner' | 'edge';
  /** Canvas size in cells (beads) and the colour of each cell. */
  cols: number;
  rows: number;
  colors: (string | null)[][];
  /** CSS size of the face element, in px. */
  width: number;
  height: number;
  transform: string;
}

/**
 * The surfaces of every placed piece, as CSS 3D transforms about the model's
 * centre. `beadPx` is the size of one bead on screen. Each piece is drawn as
 * a slab: its outer and inner faces one bead thickness apart, plus its four
 * edges coloured like the beads along them, so walls look solid. Elements
 * show their back when seen from behind, which is exactly the mirrored chart
 * the other side of a fused piece shows.
 */
export function previewFaces(
  spec: Bead3dSpec,
  pieces: readonly PreviewPiece[],
  beadPx: number,
): PreviewFace[] {
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const { min, max } = placementBounds(spec);
  const centre = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  const faces: PreviewFace[] = [];
  for (const pl of bead3dPlacements(spec)) {
    const piece = byId.get(pl.pieceId);
    if (!piece) continue;
    const { width: w, height: h } = piece;
    const inward = neg(pl.normal);
    const at = (u: number, v: number, n: number): number[] =>
      [0, 1, 2].map(
        (k) =>
          (pl.origin[k] + u * pl.uAxis[k] + v * pl.vAxis[k] + n * inward[k] - centre[k]) * beadPx,
      );
    const surface = (
      name: string,
      side: PreviewFace['side'],
      x: Vec3,
      y: Vec3,
      origin: number[],
      colors: (string | null)[][],
    ) => {
      const rows = colors.length;
      const cols = colors[0]?.length ?? 0;
      faces.push({
        key: `${pl.pieceId}#${pl.copy}:${name}`,
        side,
        cols,
        rows,
        colors,
        // Edges are one cell across their thickness, and a piece is one bead thick.
        width: cols * beadPx,
        height: rows * beadPx,
        transform: matrix(x, y, origin),
      });
    };
    const column = (x: number) => piece.colors.map((row) => [row[x] ?? null]);
    surface('outer', 'outer', pl.uAxis, pl.vAxis, at(0, 0, 0), piece.colors);
    surface('inner', 'inner', pl.uAxis, pl.vAxis, at(0, 0, 1), piece.colors);
    surface('top', 'edge', pl.uAxis, inward, at(0, 0, 0), [piece.colors[0] ?? []]);
    surface('bottom', 'edge', pl.uAxis, inward, at(0, h, 0), [piece.colors[h - 1] ?? []]);
    surface('left', 'edge', inward, pl.vAxis, at(0, 0, 0), column(0));
    surface('right', 'edge', inward, pl.vAxis, at(w, 0, 0), column(w - 1));
  }
  return faces;
}

function matrix(x: Vec3, y: Vec3, t: number[]): string {
  const z = crossUnit(x, y);
  return `matrix3d(${[...x, 0, ...y, 0, ...z, 0, ...t, 1].map(fmt).join(',')})`;
}

function neg(v: Vec3): Vec3 {
  return [-v[0], -v[1], -v[2]];
}

/** Bounding size of the build in beads, for sizing the preview. */
export function previewExtent(spec: Bead3dSpec): number {
  const { min, max } = placementBounds(spec);
  return Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

function crossUnit(a: Vec3, b: Vec3): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function fmt(n: number): string {
  const rounded = Math.round(n * 10000) / 10000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}
