import { inflateSync } from 'node:zlib';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildChartPdf } from './build-chart-pdf';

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

/** The text pdfkit drew: every content stream inflated, hex glyph strings decoded. */
function pdfText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const out: string[] = [];
  const streams = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let m = streams.exec(raw); m; m = streams.exec(raw)) {
    let body: string;
    try {
      body = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const tj of body.matchAll(/\[(.*?)\] TJ/g)) {
      const hex = [...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join('');
      out.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return out.join('\n');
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
});
