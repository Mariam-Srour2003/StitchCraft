import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildChartPdf, pdfText } from './build-chart-pdf';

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

  it('adds a row-by-row instructions page for knitting colourwork only', async () => {
    const pageCount = (buffer: Buffer) =>
      (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    const grid = encodeGrid([
      [0, null, 0, 0],
      [0, 0, 0, 0],
    ]);
    const knit = await buildChartPdf(
      makePattern({ type: 'knit_colorwork', height: 2, grid, meta: { createdFrom: 'blank' } }),
    );
    const cross = await buildChartPdf(makePattern({ height: 2, grid }));
    // chart + legend, plus the instructions page for knitting
    expect(pageCount(cross)).toBe(2);
    expect(pageCount(knit)).toBe(3);
  });

  it('spreads long instructions over several pages', async () => {
    const height = 120;
    const width = 40;
    const knit = await buildChartPdf(
      makePattern({
        type: 'knit_colorwork',
        width,
        height,
        grid: encodeGrid(
          Array.from({ length: height }, (_, y) =>
            Array.from({ length: width }, (_, x) => ((x + y) % 2 === 0 ? 0 : null)),
          ),
        ),
        meta: { createdFrom: 'blank', knitMethod: 'round' },
      }),
    );
    expect(knit.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect((knit.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(5);
  });

  describe('crochet', () => {
    const pageCount = (buffer: Buffer) =>
      (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    const grid = encodeGrid([
      [0, null, 0, 0],
      [0, 0, null, 0],
    ]);

    it('adds a written instructions page for every crochet style', async () => {
      for (const type of ['crochet_c2c', 'crochet_tapestry', 'crochet_filet'] as const) {
        const pdf = await buildChartPdf(
          makePattern({ type, height: 2, grid, meta: { createdFrom: 'blank' } }),
        );
        expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        expect(pageCount(pdf)).toBe(3);
      }
    });

    it('spreads a big C2C chart over several instruction pages', async () => {
      const size = 80;
      const pdf = await buildChartPdf(
        makePattern({
          type: 'crochet_c2c',
          width: size,
          height: size,
          grid: encodeGrid(
            Array.from({ length: size }, (_, y) =>
              Array.from({ length: size }, (_, x) => ((x + y) % 3 === 0 ? 0 : null)),
            ),
          ),
        }),
      );
      // 4 chart pages + legend + several pages for 159 diagonals.
      expect(pageCount(pdf)).toBeGreaterThan(7);
    });

    it('spells out the C2C arrows, which the standard PDF fonts lack', () => {
      expect(pdfText('Row 5 (↗, increase): 2 A')).toBe('Row 5 (up-right, increase): 2 A');
      expect(pdfText('Row 6 (↙, decrease): 1 A')).toBe('Row 6 (down-left, decrease): 1 A');
    });
  });
});
