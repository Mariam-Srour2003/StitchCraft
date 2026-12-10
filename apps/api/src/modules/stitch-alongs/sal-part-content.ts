import type { EncodedRow, PaletteEntry, RowBand, SalPartContent } from '@hobbygrid/types';
import { decodeGrid, EMPTY_CELL, encodeGrid } from '@hobbygrid/types';

/**
 * The chart for one stitch-along part: rows [rowStart, rowEnd) of the
 * pattern, with only the colours that band uses. Colours are re-indexed
 * (0..n-1 in order of first use) and each keeps its symbol and colour, so
 * the palette of a part says nothing about colours still to come.
 */
export function buildPartContent(
  grid: EncodedRow[],
  width: number,
  palette: readonly PaletteEntry[],
  band: RowBand,
): SalPartContent {
  const rows = decodeGrid(grid.slice(band.rowStart, band.rowEnd), width);
  const remap = new Map<number, number>();
  const partPalette: PaletteEntry[] = [];
  const out: (number | null)[][] = rows.map((row) => {
    const cells: (number | null)[] = [];
    for (let x = 0; x < width; x++) {
      const cell = row[x];
      const entry = cell === EMPTY_CELL ? undefined : palette[cell];
      if (!entry) {
        cells.push(null);
        continue;
      }
      let index = remap.get(cell);
      if (index === undefined) {
        index = partPalette.length;
        remap.set(cell, index);
        partPalette.push({ ...entry, index });
      }
      cells.push(index);
    }
    return cells;
  });
  return {
    width,
    height: band.rowEnd - band.rowStart,
    rows: encodeGrid(out),
    palette: partPalette,
  };
}
