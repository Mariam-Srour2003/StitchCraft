import type { EncodedRow, PaletteEntry, PatternPreview } from '@hobbygrid/types';
import { decodeGrid, EMPTY_CELL, encodeGrid } from '@hobbygrid/types';

/** Longest side of a gallery-card preview, in cells. */
export const PREVIEW_MAX_SIDE = 48;

/**
 * A downsampled copy of a pattern's grid for gallery cards: nearest-neighbour
 * sampled to at most `maxSide` cells a side, with only the colours it uses.
 * Built from the grid on every request, so it never goes stale after an
 * edit and needs no stored image (or storage URL) to serve.
 */
export function buildPatternPreview(
  grid: EncodedRow[],
  width: number,
  height: number,
  palette: readonly PaletteEntry[],
  maxSide = PREVIEW_MAX_SIDE,
): PatternPreview {
  const rows = decodeGrid(grid, width);
  const scale = Math.max(1, Math.max(width, height) / maxSide);
  const outWidth = Math.max(1, Math.round(width / scale));
  const outHeight = Math.max(1, Math.round(height / scale));

  const colors: string[] = [];
  const colorIndexByPalette = new Map<number, number>();
  const out: (number | null)[][] = [];
  for (let y = 0; y < outHeight; y++) {
    const srcRow = rows[Math.min(height - 1, Math.floor((y + 0.5) * scale))];
    const row: (number | null)[] = [];
    for (let x = 0; x < outWidth; x++) {
      const cell = srcRow ? srcRow[Math.min(width - 1, Math.floor((x + 0.5) * scale))] : EMPTY_CELL;
      const entry = cell === EMPTY_CELL ? undefined : palette[cell];
      if (!entry) {
        row.push(null);
        continue;
      }
      let index = colorIndexByPalette.get(cell);
      if (index === undefined) {
        index = colors.length;
        colors.push(entry.color.hex);
        colorIndexByPalette.set(cell, index);
      }
      row.push(index);
    }
    out.push(row);
  }
  return { width: outWidth, height: outHeight, colors, grid: encodeGrid(out) };
}
