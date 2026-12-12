import { assignSymbols, DMC_COLORS } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { inflateSync } from 'zlib';

import {
  buildChartPdf,
  c2cRowStartsOnPage,
  chartCellsPerPage,
  chartPdfLayout,
  finishedSizeNote,
  PAGE_OVERLAP,
  pdfText as pdfSafeText,
  symbolInk,
  symbolsMissingFromChartFont,
} from './build-chart-pdf';
import { planChartPages } from './chart-pages';

/**
 * Every text string drawn in a PDF. pdfkit writes text as hex strings in
 * compressed content streams; with the embedded (subset) chart font those are
 * glyph codes, mapped back to text through the font's ToUnicode CMap.
 */
function pdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const contents: string[] = [];
  const streams = /stream\r?\n([\s\S]*?)endstream/g;
  for (let m = streams.exec(raw); m; m = streams.exec(raw)) {
    try {
      contents.push(inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'));
    } catch {
      continue;
    }
  }
  const utf16 = (hex: string) => Buffer.from(hex, 'hex').swap16().toString('utf16le');
  const glyphs = new Map<number, string>();
  for (const cmap of contents.filter((c) => c.includes('begincmap'))) {
    for (const range of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      const entries = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g;
      for (const [, lo, hi, dst] of range[1].matchAll(entries)) {
        const from = parseInt(lo, 16);
        const to = parseInt(hi, 16);
        if (dst.startsWith('[')) {
          // Ligatures map to several code points, written with a space: <0066 0069>.
          [...dst.matchAll(/<([0-9a-fA-F\s]+)>/g)].forEach((d, k) =>
            glyphs.set(from + k, utf16(d[1].replace(/\s/g, ''))),
          );
        } else {
          const base = parseInt(dst.slice(1, -1), 16);
          for (let g = from; g <= to; g++) glyphs.set(g, String.fromCharCode(base + g - from));
        }
      }
    }
    for (const chars of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, src, dst] of chars[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        glyphs.set(parseInt(src, 16), utf16(dst));
      }
    }
  }
  const texts: string[] = [];
  for (const content of contents.filter((c) => !c.includes('begincmap'))) {
    for (const hex of content.matchAll(/<([0-9a-fA-F]+)>/g)) {
      if (glyphs.size > 0 && hex[1].length % 4 === 0) {
        let text = '';
        for (let k = 0; k < hex[1].length; k += 4) {
          text += glyphs.get(parseInt(hex[1].slice(k, k + 4), 16)) ?? '';
        }
        texts.push(text);
      } else {
        texts.push(Buffer.from(hex[1], 'hex').toString('latin1'));
      }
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

const pageCount = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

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
      expect(text).toContain('Row 1&2 (R-L): 1 B, 3 A');
      expect(text).toContain('Row 3 (L-R): 2 B');
      expect(text).toContain('Row 6 (R-L): 2 B');
      // grams in the legend: 3 beads + 5% -> 1 g
      expect(text).toContain('about 1 g');
    });

    it('odd-count peyote: says so, explains the turns and marks the rows that turn', async () => {
      const text = pdfText(await buildChartPdf(weave('peyote', 5, 3)));
      expect(text).toContain('Flat odd-count peyote (5 beads across)');
      expect(text).not.toContain('even-count');
      expect(text).toContain('Figure-8 turn (first turn only');
      expect(text).toContain('Modified turn (every turn after');
      // Grid row 0 is A A A B B, strung right to left; rows 1 and 2 are all B.
      // The L-R rows end on the right edge and turn there.
      expect(text).toContain('Row 1&2 (R-L): 2 B, 3 A');
      expect(text).toContain('Row 3 (L-R): 3 B, then figure-8 turn');
      expect(text).toContain('Row 4 (R-L): 2 B');
      expect(text).toContain('Row 5 (L-R): 3 B, then modified turn');
    });

    it('even-count peyote has no turn notes', async () => {
      const text = pdfText(await buildChartPdf(weave('peyote')));
      expect(text).toContain('Flat even-count peyote');
      expect(text).not.toContain('turn (end of');
      expect(text).not.toContain('then figure-8');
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
      expect(pdfSafeText('Row 5 (↗, increase): 2 A')).toBe('Row 5 (up-right, increase): 2 A');
      expect(pdfSafeText('Row 6 (↙, decrease): 1 A')).toBe('Row 6 (down-left, decrease): 1 A');
    });
  });

  describe('cell shape (#39, on the A4/Letter layout of #27)', () => {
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
        try {
          out.push(inflateSync(buffer.subarray(start, end)).toString('latin1'));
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

    const fullGrid = (width: number, height: number) =>
      encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0)));

    it('square crafts keep square cells and the usual cells per page', () => {
      for (const type of ['cross_stitch', 'diamond', 'fuse_bead', 'color_by_number'] as const) {
        const layout = chartPdfLayout(
          makePattern({ type, width: 60, height: 60, meta: { createdFrom: 'blank' } }),
        );
        expect(layout).toMatchObject({
          cellWidth: 12,
          cellHeight: 12,
          cellsPerPageX: chartCellsPerPage('a4').across,
          cellsPerPageY: chartCellsPerPage('a4').down,
        });
      }
      // Even a gauge saved on a square-celled pattern changes nothing.
      expect(
        chartPdfLayout(
          makePattern({ meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 } }),
        ),
      ).toMatchObject({ cellWidth: 12, cellHeight: 12 });
    });

    it('knitting draws cells rows:stitches wide (16.8 x 12 pt at 20 x 28)', async () => {
      const knit = makePattern({
        type: 'knit_colorwork',
        width: 30,
        height: 10,
        grid: fullGrid(30, 10),
        meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 },
      });
      const layout = chartPdfLayout(knit);
      expect(layout.cellWidth / layout.cellHeight).toBeCloseTo(28 / 20);
      expect(layout.cellsPerPageX).toBe(chartCellsPerPage('a4', 28 / 20).across);
      expect(layout.cellsPerPageX).toBeLessThan(chartCellsPerPage('a4').across);
      const streams = contentStreams(await buildChartPdf(knit));
      expect(rectsOfSize(streams, '16.8', '12')).toBe(30 * 10 * layout.totalTiles);
      expect(rectsOfSize(streams, '12', '12')).toBe(0);
    });

    it("follows the pattern's own gauge", () => {
      const layout = chartPdfLayout(
        makePattern({
          type: 'knit_colorwork',
          meta: { createdFrom: 'blank', stitchGauge: 22, rowGauge: 33 },
        }),
      );
      expect(layout.cellHeight).toBe(12);
      expect(layout.cellWidth).toBeCloseTo(18);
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

  describe('mosaic', () => {
    const mosaic = (width: number, height: number) =>
      makePattern({
        type: 'mosaic',
        width,
        height,
        grid: encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0))),
        meta: { createdFrom: 'blank', tileSizeMm: 20, groutMm: 2 },
      });

    it('adds a sheet map page after the legend', async () => {
      const pdf = await buildChartPdf(mosaic(4, 4));
      // chart + legend + sheet map
      expect(pageCount(pdf)).toBe(3);
      const text = pdfText(pdf);
      expect(text).toContain('Sheet map');
      expect(text).toContain('A1: columns 1-4, rows 1-4');
      // 16 tiles -> 18 with spare -> one 225-tile sheet
      expect(text).toContain('16 tiles, 18 with 10% spare = 1 sheet');
      expect(text).toMatch(/DMC thread colours, used as a colour reference/);
    });

    it('numbers sheet sections A1, A2 ... B1 across a larger design', async () => {
      const text = pdfText(await buildChartPdf(mosaic(20, 20)));
      // 20 mm tiles: 15 x 15 per sheet -> 2 x 2 sections
      for (const label of ['A1: columns 1-15, rows 1-15', 'A2: columns 16-20', 'B1', 'B2'])
        expect(text).toContain(label);
    });
  });

  describe('pixel quilt', () => {
    it('adds a cutting list and a piecing order page', async () => {
      const pattern = makePattern({
        type: 'pixel_quilt',
        width: 6,
        height: 2,
        palette: [
          { index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
          { index: 1, symbol: 'B', color: { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 } } },
        ],
        grid: encodeGrid([
          [0, 0, 1, 0, 0, 0],
          [1, 1, 1, 1, 0, 0],
        ]),
        meta: { createdFrom: 'blank', quiltSquareIn: 2 },
      });
      const pdf = await buildChartPdf(pattern);
      // chart + legend + cutting list + piecing order
      expect(pageCount(pdf)).toBe(4);
      const text = pdfText(pdf);
      expect(text).toContain('Cutting list');
      // 7 red squares at 2" finished: one 2½" strip (16 a strip) -> 1/8 yd
      expect(text).toContain('cut 1 strip 2½" × WOF, subcut 7 squares - buy 1/8 yd');
      expect(text).toContain('Piecing order');
      expect(text).toContain('Row 1: #1 ×2, #2, #1 ×3');
      expect(text).toContain('Row 2: #2 ×4, #1 ×2');
      expect(text).toMatch(/Strip piecing: 4 runs/);
    });
  });

  it('cross-stitch charts get no craft pages', async () => {
    expect(pageCount(await buildChartPdf(makePattern()))).toBe(2);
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

    describe('C2C row numbers on the chart pages', () => {
      /** The chart pages the PDF draws for a pattern on A4 (C2C cells are square). */
      const pagesOf = (pattern: ReturnType<typeof makePattern>) => {
        const { across, down } = chartCellsPerPage('a4', 1);
        return planChartPages(pattern.width, pattern.height, across, down, PAGE_OVERLAP).pages;
      };
      const c2c = (width: number, height: number) =>
        makePattern({
          type: 'crochet_c2c',
          width,
          height,
          grid: encodeGrid(Array.from({ length: height }, () => new Array(width).fill(0))),
        });

      it("puts each diagonal's number in its first cell, like the viewer", () => {
        // 3 x 2: rows start at the bottom-right corner, run along the bottom
        // edge, then up the left edge: 1 at (2,1), 2 at (1,1), 3 at (0,1), 4 at (0,0).
        const pattern = c2c(3, 2);
        const [page] = pagesOf(pattern);
        const starts = c2cRowStartsOnPage(pattern, page);
        expect([...starts.entries()].sort((a, b) => a[1] - b[1])).toEqual([
          [1 * 3 + 2, 1],
          [1 * 3 + 1, 2],
          [1 * 3 + 0, 3],
          [0 * 3 + 0, 4],
        ]);
      });

      it('numbers every diagonal once across a chart split over several pages', () => {
        const pattern = c2c(80, 90);
        const pages = pagesOf(pattern);
        expect(pages.length).toBeGreaterThan(1);
        const numbers: number[] = [];
        for (const page of pages) {
          for (const [key, row] of c2cRowStartsOnPage(pattern, page)) {
            const x = key % pattern.width;
            const y = Math.floor(key / pattern.width);
            // Count each number on the page that owns its cell, not where it is repeated in grey.
            if (x >= page.columns.ownStart && y >= page.rows.ownStart) numbers.push(row);
          }
        }
        expect(numbers.sort((a, b) => a - b)).toEqual(
          Array.from({ length: 80 + 90 - 1 }, (_, i) => i + 1),
        );
      });

      it('prints the numbers in the PDF', async () => {
        const text = pdfText(await buildChartPdf(c2c(3, 2)));
        for (const n of ['1', '2', '3', '4']) expect(text).toContain(n);
      });

      it('only on C2C charts', () => {
        for (const type of ['cross_stitch', 'crochet_tapestry', 'crochet_filet'] as const) {
          const pattern = makePattern({ type });
          for (const page of pagesOf(pattern)) {
            expect(c2cRowStartsOnPage(pattern, page).size).toBe(0);
          }
        }
      });
    });
  });
});
