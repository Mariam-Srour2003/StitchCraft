import { inflateSync } from 'node:zlib';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildChartPdf, chartPdfLayout, finishedSizeNote } from './build-chart-pdf';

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

  describe('cell shape', () => {
    const pageCount = (buffer: Buffer) =>
      (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

    /** Every page content stream, inflated, joined. */
    function contentStreams(buffer: Buffer): string {
      const raw = buffer.toString('latin1');
      const out: string[] = [];
      const re = /(?<!end)stream\r?\n/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(raw))) {
        const start = match.index + match[0].length;
        const end = raw.indexOf('endstream', start);
        if (end < 0) break;
        const bytes = buffer.subarray(start, end);
        try {
          out.push(inflateSync(bytes).toString('latin1'));
        } catch {
          // not a Flate stream (fonts etc.)
        }
        re.lastIndex = end;
      }
      return out.join('\n');
    }

    /** Filled cell rectangles ("x y w h re") whose size is w x h. */
    function rectsOfSize(streams: string, w: string, h: string): number {
      return (streams.match(new RegExp(`[\\d.]+ [\\d.]+ ${w} ${h} re`, 'g')) ?? []).length;
    }

    function fullGrid(width: number, height: number) {
      return encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0)));
    }

    it('square crafts keep the old layout: 14 pt cells, 37 x 48 per page, same page count', async () => {
      for (const type of ['cross_stitch', 'diamond', 'fuse_bead', 'color_by_number'] as const) {
        const layout = chartPdfLayout(
          makePattern({ type, width: 60, height: 60, meta: { createdFrom: 'blank' } }),
        );
        expect(layout).toMatchObject({
          cellWidth: 14,
          cellHeight: 14,
          cellsPerPageX: 37,
          cellsPerPageY: 48,
          originX: 54,
          originY: 60,
          tilesX: 2,
          tilesY: 2,
          totalTiles: 4,
        });
      }
      // Even a gauge saved on a square-celled pattern changes nothing.
      expect(
        chartPdfLayout(
          makePattern({ meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 } }),
        ),
      ).toMatchObject({ cellWidth: 14, cellHeight: 14 });

      const cross = await buildChartPdf(
        makePattern({ width: 60, height: 60, grid: fullGrid(60, 60) }),
      );
      expect(pageCount(cross)).toBe(4 + 1); // chart pages + legend
      const streams = contentStreams(cross);
      expect(rectsOfSize(streams, '14', '14')).toBeGreaterThanOrEqual(60 * 60);
      expect(streams).toContain('54 60 14 14 re');
    });

    it('knitting draws cells rows:stitches wide (19.6 x 14 pt at 20 x 28)', async () => {
      const knit = makePattern({
        type: 'knit_colorwork',
        width: 30,
        height: 10,
        grid: fullGrid(30, 10),
        meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 },
      });
      const layout = chartPdfLayout(knit);
      expect(layout.cellWidth / layout.cellHeight).toBeCloseTo(28 / 20);
      expect(layout.cellsPerPageX).toBe(26);
      expect(layout.totalTiles).toBe(2);

      const buffer = await buildChartPdf(knit);
      // 2 chart pages + legend + row instructions
      expect(pageCount(buffer)).toBe(4);
      const streams = contentStreams(buffer);
      expect(rectsOfSize(streams, '19.6', '14')).toBe(30 * 10);
      // The only square left is the legend's colour swatch.
      expect(rectsOfSize(streams, '14', '14')).toBe(knit.palette.length);
      expect(streams).toContain('54 60 19.6 14 re');
      // Second cell of the first row starts one stitch width along.
      expect(streams).toContain('73.6 60 19.6 14 re');
    });

    it("follows the pattern's own gauge", () => {
      const layout = chartPdfLayout(
        makePattern({
          type: 'knit_colorwork',
          meta: { createdFrom: 'blank', stitchGauge: 22, rowGauge: 33 },
        }),
      );
      expect(layout.cellHeight).toBe(14);
      expect(layout.cellWidth).toBeCloseTo(21);
    });

    it('states the finished size when the pattern stores a gauge', () => {
      const note = finishedSizeNote(
        makePattern({
          type: 'knit_colorwork',
          width: 40,
          height: 56,
          meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 },
        }),
      );
      expect(note).toContain('20 sts x 28 rows per 10 cm');
      expect(note).toContain('20.0 x 20.0 cm');
      expect(note).toContain('7.9 x 7.9 in');
      expect(finishedSizeNote(makePattern({ type: 'knit_colorwork' }))).toBeNull();
      expect(
        finishedSizeNote(
          makePattern({ meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 } }),
        ),
      ).toBeNull();
    });
  });
});
