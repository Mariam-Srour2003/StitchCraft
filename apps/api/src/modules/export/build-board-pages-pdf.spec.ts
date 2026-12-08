import { findBeadCatalogue, splitIntoBoards } from '@hobbygrid/color';
import type { BeadCatalogue, Pattern } from '@hobbygrid/types';
import { decodeGrid, encodeGrid } from '@hobbygrid/types';

import { beadGlyph, buildBoardPagesPdf, countBoardBeads } from './build-board-pages-pdf';

function catalogue(id: string): BeadCatalogue {
  const found = findBeadCatalogue(id);
  if (!found) throw new Error(`${id} catalogue missing`);
  return found;
}

const hama = catalogue('hama-midi');

function makeBeadPattern(width: number, height: number, overrides: Partial<Pattern> = {}): Pattern {
  // Left half white (index 0), right half black (index 1), bottom-right cell empty.
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === width - 1 && y === height - 1 ? null : x < width / 2 ? 0 : 1,
    ),
  );
  return {
    id: 'p1',
    projectId: 'proj-1',
    name: 'Bead Test',
    type: 'fuse_bead',
    width,
    height,
    palette: [
      { index: 0, symbol: 'A', color: hama.colors[0] },
      { index: 1, symbol: 'T', color: hama.colors[17] },
    ],
    grid: encodeGrid(rows),
    meta: { createdFrom: 'blank', beadCatalogueId: 'hama-midi', boardPegs: 29 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function pageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
}

function mediaBoxes(pdf: Buffer): string[] {
  return pdf.toString('latin1').match(/\/MediaBox \[[^\]]+\]/g) ?? [];
}

describe('buildBoardPagesPdf', () => {
  it('produces a PDF with a board map plus one page per board (58 x 40 on 29-peg boards)', async () => {
    const pdf = await buildBoardPagesPdf(makeBeadPattern(58, 40));
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1 + 4);
  });

  it('counts pages for partial edge boards too (60 x 40 -> 3 x 2 boards)', async () => {
    const pdf = await buildBoardPagesPdf(makeBeadPattern(60, 40));
    expect(pageCount(pdf)).toBe(1 + 6);
  });

  it('defaults to A4 and can print on US Letter', async () => {
    const a4 = await buildBoardPagesPdf(makeBeadPattern(10, 10));
    const letter = await buildBoardPagesPdf(makeBeadPattern(10, 10), { paper: 'letter' });
    expect(mediaBoxes(a4)[0]).toMatch(/595\.28 841\.89/);
    expect(mediaBoxes(letter)[0]).toMatch(/612 792/);
    expect(pageCount(a4)).toBe(2);
    expect(pageCount(letter)).toBe(2);
  });

  it('fits a 57-peg board of mini beads and falls back to the default bead line', async () => {
    const mini = await buildBoardPagesPdf(
      makeBeadPattern(60, 60, {
        meta: { createdFrom: 'blank', beadCatalogueId: 'perler-mini', boardPegs: 57 },
      }),
      { paper: 'letter' },
    );
    expect(pageCount(mini)).toBe(1 + 4);
    const unknownLine = await buildBoardPagesPdf(
      makeBeadPattern(30, 30, { meta: { createdFrom: 'blank', beadCatalogueId: 'nope' } }),
    );
    // Perler default: 29-peg boards -> 2 x 2
    expect(pageCount(unknownLine)).toBe(1 + 4);
  });

  it('never spills onto extra pages, even with many colours or an oversized custom board', async () => {
    const width = 29;
    const palette = hama.colors
      .slice(0, 60)
      .map((color, index) => ({ index, symbol: index < 26 ? 'A' : '●', color }));
    const rows = Array.from({ length: 29 }, (_, y) =>
      Array.from({ length: width }, (_, x) => (y * width + x) % palette.length),
    );
    const pdf = await buildBoardPagesPdf(
      makeBeadPattern(width, 29, { palette, grid: encodeGrid(rows) }),
    );
    expect(pageCount(pdf)).toBe(2);

    const huge = await buildBoardPagesPdf(
      makeBeadPattern(50, 50, {
        meta: { createdFrom: 'blank', beadCatalogueId: 'hama-midi', boardPegs: 100 },
      }),
    );
    expect(pageCount(huge)).toBe(2);
  });

  it('handles an empty pattern', async () => {
    const pdf = await buildBoardPagesPdf(
      makeBeadPattern(5, 5, {
        palette: [],
        grid: encodeGrid(Array.from({ length: 5 }, () => new Array(5).fill(null))),
      }),
    );
    expect(pageCount(pdf)).toBe(2);
  });
});

describe('countBoardBeads', () => {
  it('counts only the beads on each board, per colour', () => {
    const pattern = makeBeadPattern(58, 40);
    const decoded = decodeGrid(pattern.grid, pattern.width);
    const { boards } = splitIntoBoards(58, 40, 29);
    const counts = boards.map((board) => countBoardBeads(decoded, board, 2));
    expect(counts).toEqual([
      [29 * 29, 0], // A1: all white
      [0, 29 * 29], // A2: all black
      [29 * 11, 0], // B1: partial board, 11 rows
      [0, 29 * 11 - 1], // B2: partial, minus the empty corner cell
    ]);
    const total = counts.reduce((sum, c) => sum + c[0] + c[1], 0);
    expect(total).toBe(58 * 40 - 1);
  });

  it('ignores empty cells and indices outside the palette', () => {
    const decoded = [Int16Array.from([0, -1, 2, 1])];
    expect(countBoardBeads(decoded, { x: 0, y: 0, width: 4, height: 1 }, 2)).toEqual([1, 1]);
  });
});

describe('beadGlyph', () => {
  it('uses the symbol when the PDF font can draw it, else the palette number', () => {
    const color = hama.colors[0];
    expect(beadGlyph({ index: 0, symbol: 'A', color }, 0)).toBe('A');
    expect(beadGlyph({ index: 30, symbol: '★', color }, 30)).toBe('31');
  });
});
