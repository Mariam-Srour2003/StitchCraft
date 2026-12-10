import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { inflateSync } from 'zlib';

import { buildChartPdf, pdfText, ROW_NUMBER_FONT_PT } from './build-chart-pdf';

interface PdfTextRun {
  page: number;
  /** Left of the text box and its baseline, in points from the page's top-left. */
  x: number;
  baseline: number;
  size: number;
  bold: boolean;
  text: string;
}

/**
 * The text a chart PDF draws, read back from its (deflated) page content
 * streams: pdfkit writes each string as `x y Tm /Fn size Tf [<hex>] TJ`
 * under a flip to top-left coordinates.
 */
function pdfTextRuns(pdf: Buffer): PdfTextRun[] {
  const raw = pdf.toString('latin1');
  // Font objects that are Helvetica-Bold, by object number.
  const boldFonts = new Set(
    [...raw.matchAll(/(\d+) 0 obj\s*<<[^>]*?\/BaseFont \/Helvetica-Bold\b/g)].map((m) => m[1]),
  );
  const fontRefs = new Map<string, string>();
  for (const m of raw.matchAll(/\/(F\d+) (\d+) 0 R/g)) fontRefs.set(m[1], m[2]);
  const runs: PdfTextRun[] = [];
  let page = 0;
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue; // not a deflated content stream (fonts, images...)
    }
    if (!content.includes(' cm')) continue;
    page++;
    const re =
      /1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*\/(F\d+) ([\d.]+) Tf\s*\[((?:<[0-9a-f]*>\s*-?[\d.]*\s*)+)\] TJ/g;
    for (const t of content.matchAll(re)) {
      const text = [...t[5].matchAll(/<([0-9a-f]*)>/g)]
        .map((h) => Buffer.from(h[1], 'hex').toString('latin1'))
        .join('');
      runs.push({
        page,
        x: Number(t[1]),
        baseline: 792 - Number(t[2]),
        size: Number(t[4]),
        bold: boldFonts.has(fontRefs.get(t[3]) ?? ''),
        text,
      });
    }
  }
  return runs;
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

    describe('C2C row numbers on the chart pages', () => {
      // Same layout as the PDF: cells of 14 pt from (54, 60) on each page.
      const CELL = 14;
      const cellOf = (run: PdfTextRun) => ({
        x: Math.floor((run.x - 54) / CELL),
        y: Math.floor((run.baseline - 60 - 0.01) / CELL),
      });
      const rowNumbers = (runs: PdfTextRun[]) => runs.filter((r) => r.size === ROW_NUMBER_FONT_PT);

      it("prints each diagonal's number in its first cell, like the viewer", async () => {
        // 3 x 2: rows start at the bottom-right corner, run along the bottom
        // edge, then up the left edge (hand-worked: 1 at (2,1), 2 at (1,1),
        // 3 at (0,1), 4 at (0,0)).
        const pdf = await buildChartPdf(
          makePattern({
            type: 'crochet_c2c',
            width: 3,
            height: 2,
            grid: encodeGrid([
              [0, 0, 0],
              [0, null, 0],
            ]),
          }),
        );
        const numbers = rowNumbers(pdfTextRuns(pdf)).filter((r) => r.page === 1);
        expect(numbers.map((r) => ({ text: r.text, ...cellOf(r), bold: r.bold }))).toEqual([
          { text: '1', x: 2, y: 1, bold: true },
          { text: '2', x: 1, y: 1, bold: true },
          { text: '3', x: 0, y: 1, bold: true },
          { text: '4', x: 0, y: 0, bold: true },
        ]);
      });

      it("keeps clear of the cell's palette number", async () => {
        const pdf = await buildChartPdf(
          makePattern({
            type: 'crochet_c2c',
            width: 2,
            height: 2,
            grid: encodeGrid([
              [0, 0],
              [0, 0],
            ]),
          }),
        );
        const runs = pdfTextRuns(pdf).filter((r) => r.page === 1);
        const symbols = runs.filter((r) => r.size === 7);
        expect(rowNumbers(runs)).toHaveLength(3);
        for (const label of rowNumbers(runs)) {
          const cell = cellOf(label);
          const symbol = symbols.find((s) => cellOf(s).x === cell.x && cellOf(s).y === cell.y);
          expect(symbol).toBeDefined();
          // Glyph tops are a cap height (0.718 em in Helvetica) above the baseline.
          const labelTop = label.baseline - 0.718 * label.size;
          expect(labelTop).toBeGreaterThan(symbol!.baseline + 0.5);
          // ...and the label stays inside its cell.
          expect(label.baseline).toBeLessThan(60 + (cell.y + 1) * CELL);
        }
      });

      it('numbers every diagonal across a chart split over several pages', async () => {
        const width = 50;
        const height = 60;
        const pdf = await buildChartPdf(
          makePattern({
            type: 'crochet_c2c',
            width,
            height,
            grid: encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0))),
          }),
        );
        const numbers = rowNumbers(pdfTextRuns(pdf)).map((r) => Number(r.text));
        expect(numbers.sort((a, b) => a - b)).toEqual(
          Array.from({ length: width + height - 1 }, (_, i) => i + 1),
        );
      });

      it('only on C2C charts', async () => {
        for (const type of ['cross_stitch', 'crochet_tapestry', 'crochet_filet'] as const) {
          const pdf = await buildChartPdf(makePattern({ type }));
          expect(rowNumbers(pdfTextRuns(pdf))).toEqual([]);
        }
      });
    });
  });
});
