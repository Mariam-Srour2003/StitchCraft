import type { DmcColor, EncodedRow, PaletteEntry } from '@hobbygrid/types';
import { catalogueLabel, decodeRow, isDmcColor } from '@hobbygrid/types';

import { beadPacksNeeded } from '../materials/materials';

/** One piece's pattern as far as materials care: its colours, its cells, how many copies. */
export interface MaterialsPiece {
  name: string;
  width: number;
  palette: readonly PaletteEntry[];
  grid: readonly EncodedRow[];
  quantity: number;
}

export interface ProjectMaterialLine {
  /** Brand + code for a bead colour, or the hex for a custom colour. */
  key: string;
  label: string;
  hex: string;
  color: DmcColor | null;
  /** Beads of this colour across every copy of every piece. */
  count: number;
  /** Packs to buy, with the usual spare allowance (see `beadPacksNeeded`). */
  packs: number;
  /** Pieces that use it, e.g. "Wall A (×2)". */
  pieces: string[];
}

export interface ProjectMaterials {
  lines: ProjectMaterialLine[];
  totalBeads: number;
  totalPacks: number;
}

/**
 * Beads for a whole 3D build: each piece's colour counts times how many
 * copies of it are made, added up per colour across pieces, then rounded up
 * to packs once (so two pieces needing 600 white each need 2 packs, not one
 * each plus spare twice). Sorted by count, largest first.
 */
export function bead3dMaterials(pieces: readonly MaterialsPiece[]): ProjectMaterials {
  const byKey = new Map<string, ProjectMaterialLine & { pieceSet: Set<string> }>();
  for (const piece of pieces) {
    const counts = new Array<number>(piece.palette.length).fill(0);
    for (const row of piece.grid) {
      for (const cell of decodeRow(row, piece.width)) if (cell >= 0) counts[cell]++;
    }
    piece.palette.forEach((entry, i) => {
      const count = (counts[i] ?? 0) * piece.quantity;
      if (count === 0) return;
      const color = isDmcColor(entry.color) ? entry.color : null;
      const key = color ? `${color.brand ?? 'DMC'} ${color.code}` : entry.color.hex.toLowerCase();
      let line = byKey.get(key);
      if (!line) {
        line = {
          key,
          label: catalogueLabel(entry.color),
          hex: entry.color.hex,
          color,
          count: 0,
          packs: 0,
          pieces: [],
          pieceSet: new Set(),
        };
        byKey.set(key, line);
      }
      line.count += count;
      line.pieceSet.add(piece.name);
    });
  }
  const lines = [...byKey.values()]
    .map(({ pieceSet, ...line }) => ({
      ...line,
      packs: beadPacksNeeded(line.count),
      pieces: [...pieceSet],
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return {
    lines,
    totalBeads: lines.reduce((n, l) => n + l.count, 0),
    totalPacks: lines.reduce((n, l) => n + l.packs, 0),
  };
}
