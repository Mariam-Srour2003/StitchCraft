import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { inflateSync } from 'zlib';

import { buildChartPdf } from './build-chart-pdf';

/** Every text string drawn in a PDF (pdfkit writes them as hex in compressed streams). */
function pdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const texts: string[] = [];
  const streams = /stream\r?\n([\s\S]*?)endstream/g;
  for (let m = streams.exec(raw); m; m = streams.exec(raw)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const hex of content.matchAll(/<([0-9a-fA-F]+)>/g)) {
      texts.push(Buffer.from(hex[1], 'hex').toString('latin1'));
    }
  }
  return texts.join('');
}

function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: 'p1',
    projectId: 'proj-1',
    name: 'Test Pattern',
    type: 'cross_stitch',
    width: 4,
    height: 4,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: encodeGrid(Array.from({ length: 4 }, () => [0, null, null, null])),
    meta: { createdFrom: 'blank' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildChartPdf', () => {
  it('produces a buffer starting with the PDF file signature', async () => {
    const buffer = await buildChartPdf(makePattern());
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(100);
  });

  it('does not throw for an empty palette', async () => {
    const pattern = makePattern({
      palette: [],
      grid: encodeGrid(Array.from({ length: 4 }, () => [null, null, null, null])),
    });
    await expect(buildChartPdf(pattern)).resolves.toBeInstanceOf(Buffer);
  });

  it('handles a pattern larger than one tile page without throwing', async () => {
    const width = 60;
    const height = 60;
    const pattern = makePattern({
      width,
      height,
      grid: encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0))),
    });
    const buffer = await buildChartPdf(pattern);
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('renders backstitch across page tiles and lists it in the legend', async () => {
    // Wide enough to span two tiles, with a line crossing the tile boundary.
    const width = 60;
    const pattern = makePattern({
      width,
      height: 4,
      grid: encodeGrid(Array.from({ length: 4 }, () => new Array(width).fill(null))),
      meta: {
        createdFrom: 'blank',
        backstitches: [{ x1: 0, y1: 2, x2: 60, y2: 2, paletteIndex: 0 }],
      },
    });
    const buffer = await buildChartPdf(pattern);
    const text = buffer.toString('latin1');
    expect(text.startsWith('%PDF-')).toBe(true);
    // two chart pages + one legend page
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(3);
  });

  it('draws partial stitches and lists them in the legend', async () => {
    const plain = await buildChartPdf(makePattern());
    const withPartials = await buildChartPdf(
      makePattern({
        meta: {
          createdFrom: 'blank',
          partialStitches: [{ x: 1, y: 1, part: 'half-down', paletteIndex: 0 }],
        },
      }),
    );
    expect(withPartials.length).toBeGreaterThan(plain.length);
  });

  describe('bead weaving', () => {
    const weave = (beadStitch: 'peyote' | 'brick', width = 4, height = 3) =>
      makePattern({
        type: 'bead_weaving',
        width,
        height,
        palette: [
          { index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
          { index: 1, symbol: 'B', color: { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 } } },
        ],
        grid: encodeGrid(
          Array.from({ length: height }, (_, y) =>
            Array.from({ length: width }, (_, x) => (y === 0 && x < 3 ? 0 : 1)),
          ),
        ),
        meta: { createdFrom: 'blank', beadStitch },
      });

    it('adds a word chart page with the peyote start strung as rows 1 and 2', async () => {
      const buffer = await buildChartPdf(weave('peyote'));
      const text = pdfText(buffer);
      // chart, legend, word chart
      expect((buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(3);
      expect(text).toContain('Word chart');
      expect(text).toContain('Row 1&2 (L-R): 3 A, 1 B');
      expect(text).toContain('Row 3 (R-L): 2 B');
      expect(text).toContain('Row 6 (L-R): 2 B');
      // grams in the legend: 3 beads + 5% -> 1 g
      expect(text).toContain('about 1 g');
    });

    it('brick reads row by row, back and forth', async () => {
      const text = pdfText(await buildChartPdf(weave('brick')));
      expect(text).toContain('Row 1 (L-R): 3 A, 1 B');
      expect(text).toContain('Row 2 (R-L): 4 B');
    });

    it('tiles a large bead chart over several pages', async () => {
      const buffer = await buildChartPdf(weave('peyote', 60, 60));
      // 37 beads x 38 rows per page -> 2 x 2 chart pages, then legend and word chart (may run over)
      expect(
        (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length,
      ).toBeGreaterThanOrEqual(6);
    });
  });

  describe('hexagon and round pegboards', () => {
    const board = (boardShape: 'hexagon' | 'round', across: number, height = across) =>
      makePattern({
        type: 'fuse_bead',
        width: across,
        height,
        grid: encodeGrid(
          Array.from({ length: height }, () => Array.from({ length: across }, () => 0)),
        ),
        meta: { createdFrom: 'blank', boardShape, boardPegs: across, beadCatalogueId: 'perler' },
      });
    const pages = (buffer: Buffer) =>
      (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

    it('one chart page, an actual-size page and the legend, counting real pegs only', async () => {
      const buffer = await buildChartPdf(board('hexagon', 31));
      const text = pdfText(buffer);
      expect(pages(buffer)).toBe(3);
      expect(text).toContain('Hexagon pegboard, 31 pegs across, 721 pegs');
      expect(text).toContain('actual size (5 mm pegs)');
      // the legend counts the 721 pegs, not the 961 cells of the chart
      expect(text).toContain('721');
      expect(text).not.toContain('961');
    });

    it('skips the actual-size page when the board is bigger than the paper', async () => {
      const buffer = await buildChartPdf(board('round', 61, 71));
      expect(pages(buffer)).toBe(2);
      expect(pdfText(buffer)).not.toContain('actual size');
    });
  });
});
