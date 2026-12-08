import { assignSymbols, DMC_COLORS } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import {
  buildChartPdf,
  chartCellsPerPage,
  symbolInk,
  symbolsMissingFromChartFont,
} from './build-chart-pdf';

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

  describe('paper', () => {
    const mediaBoxes = (buffer: Buffer) =>
      Array.from(buffer.toString('latin1').matchAll(/\/MediaBox \[([^\]]+)\]/g), (m) =>
        m[1].trim().split(/\s+/).map(Number),
      );

    it('defaults to A4 (595.28 x 841.89 pt) on every page', async () => {
      const boxes = mediaBoxes(await buildChartPdf(makePattern()));
      expect(boxes.length).toBeGreaterThanOrEqual(2);
      for (const box of boxes) expect(box).toEqual([0, 0, 595.28, 841.89]);
    });

    it('lays out US Letter (612 x 792 pt) when asked', async () => {
      const boxes = mediaBoxes(await buildChartPdf(makePattern(), { paper: 'letter' }));
      expect(boxes.length).toBeGreaterThanOrEqual(2);
      for (const box of boxes) expect(box).toEqual([0, 0, 612, 792]);
    });

    it('fits the cells per page to the paper', () => {
      expect(chartCellsPerPage('a4')).toEqual({ across: 42, down: 59 });
      expect(chartCellsPerPage('letter')).toEqual({ across: 43, down: 55 });
    });

    it('needs more pages for a pattern just wider than a page, with the overlap', async () => {
      const { across } = chartCellsPerPage('a4');
      const pageCount = async (width: number) => {
        const text = (
          await buildChartPdf(
            makePattern({
              width,
              height: 2,
              grid: encodeGrid(Array.from({ length: 2 }, () => new Array(width).fill(0))),
            }),
          )
        ).toString('latin1');
        return (text.match(/\/Type \/Page\b/g) ?? []).length;
      };
      expect(await pageCount(across)).toBe(2); // one chart page + key
      expect(await pageCount(across + 1)).toBe(3);
    });
  });

  describe('symbols', () => {
    it('embeds a font that draws every symbol the palette can be assigned', () => {
      // 300 covers the whole single-glyph alphabet and many two-glyph combinations.
      expect(symbolsMissingFromChartFont(assignSymbols(300))).toEqual([]);
    });

    it('reports glyphs the font lacks, which would fall back to numbers', () => {
      expect(symbolsMissingFromChartFont(['A', '\u{1F9F5}'])).toEqual(['\u{1F9F5}']);
    });

    it('embeds DejaVu Sans as a subset', async () => {
      const text = (await buildChartPdf(makePattern())).toString('latin1');
      expect(text).toMatch(/\/BaseFont \/[A-Z]{6}\+DejaVuSans/);
      expect(text).not.toMatch(/\/BaseFont \/Helvetica/);
    });

    it('prints a 40-colour, 120x90 chart with symbols, not numbers, in a reasonable size', async () => {
      const symbols = assignSymbols(40);
      const width = 120;
      const height = 90;
      const buffer = await buildChartPdf(
        makePattern({
          width,
          height,
          palette: symbols.map((symbol, index) => ({
            index,
            symbol,
            color: DMC_COLORS[index * 10],
          })),
          grid: encodeGrid(
            Array.from({ length: height }, (_, y) =>
              Array.from({ length: width }, (_, x) => (x + y) % 40),
            ),
          ),
        }),
      );
      const text = buffer.toString('latin1');
      // 3 x 2 chart pages on A4 + the key.
      expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(7);
      // The font is subset: far smaller than the 760 KB TTF.
      expect(buffer.length).toBeLessThan(400_000);
    });

    it('uses black symbols on light and mid tones, white on dark ones', () => {
      expect(symbolInk({ r: 255, g: 255, b: 255 })).toBe('#000000');
      expect(symbolInk({ r: 140, g: 140, b: 140 })).toBe('#000000');
      expect(symbolInk({ r: 100, g: 100, b: 100 })).toBe('#ffffff');
      expect(symbolInk({ r: 0, g: 0, b: 0 })).toBe('#ffffff');
    });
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
});
