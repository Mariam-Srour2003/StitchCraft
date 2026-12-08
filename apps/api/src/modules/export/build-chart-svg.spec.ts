import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildChartSvg } from './build-chart-svg';

function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: 'p1',
    projectId: 'proj-1',
    name: 'Test',
    type: 'cross_stitch',
    width: 2,
    height: 2,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: encodeGrid([
      [0, null],
      [null, null],
    ]),
    meta: { createdFrom: 'blank' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildChartSvg', () => {
  it('produces a well-formed svg root sized to width*height*cellSize', () => {
    const svg = buildChartSvg(makePattern(), { cellSize: 10 });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"');
    expect(svg.trim().endsWith('</svg>')).toBe(true);
  });

  it('draws exactly one colored+symbol cell for a single painted cell', () => {
    const svg = buildChartSvg(makePattern(), { cellSize: 10 });
    expect(svg).toContain('fill="#FF0000"');
    expect(svg).toContain('>A<');
  });

  it('does not draw a colored rect or symbol for empty cells', () => {
    const svg = buildChartSvg(makePattern(), { cellSize: 10 });
    const coloredRects = svg.match(/fill="#FF0000"/g) ?? [];
    expect(coloredRects).toHaveLength(1); // only the one painted cell, not the 3 empty ones
  });

  it('draws (width+1) vertical and (height+1) horizontal grid lines', () => {
    const svg = buildChartSvg(
      makePattern({
        width: 3,
        height: 2,
        grid: encodeGrid([
          [null, null, null],
          [null, null, null],
        ]),
      }),
    );
    const lines = svg.match(/<line/g) ?? [];
    expect(lines).toHaveLength(4 + 3); // (3+1) vertical + (2+1) horizontal
  });

  it('escapes XML-special characters in a symbol glyph', () => {
    const svg = buildChartSvg(
      makePattern({
        palette: [
          { index: 0, symbol: '<', color: { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 } } },
        ],
      }),
    );
    expect(svg).not.toContain('>|<<'); // never an unescaped bare "<" inside text content
    expect(svg).toContain('&lt;');
  });

  it('skips a cell whose palette index has no matching entry rather than throwing', () => {
    expect(() => buildChartSvg(makePattern({ palette: [] }))).not.toThrow();
  });

  it('draws backstitch lines on top, in their palette color', () => {
    const svg = buildChartSvg(
      makePattern({
        meta: {
          createdFrom: 'blank',
          backstitches: [{ x1: 0, y1: 0, x2: 1, y2: 1, paletteIndex: 0 }],
        },
      }),
      { cellSize: 10 },
    );
    const line = '<line x1="0" y1="0" x2="10" y2="10"';
    expect(svg).toContain(line);
    expect(svg.indexOf(line)).toBeGreaterThan(svg.lastIndexOf('stroke-width="0.5"'));
    expect(svg).toMatch(
      /x2="10" y2="10" stroke="#[0-9A-Fa-f]{6}" stroke-width="1.5" stroke-linecap="round"/,
    );
  });

  it('draws half and quarter stitches in their cell, edged and in the thread colour', () => {
    const svg = buildChartSvg(
      makePattern({
        meta: {
          createdFrom: 'blank',
          partialStitches: [
            { x: 1, y: 0, part: 'half-up', paletteIndex: 0 },
            { x: 0, y: 1, part: 'quarter-br', paletteIndex: 0 },
          ],
        },
      }),
      { cellSize: 10 },
    );
    // "/" in cell (1,0): bottom-left (10,10) to top-right (20,0)
    expect(svg).toContain('<line x1="10" y1="10" x2="20" y2="0" stroke="#3a3530"');
    expect(svg).toMatch(
      /<line x1="10" y1="10" x2="20" y2="0" stroke="#[0-9A-Fa-f]{6}" stroke-width="2.4"/,
    );
    // quarter from the bottom-right corner of cell (0,1) to its centre
    expect(svg).toContain('<line x1="10" y1="20" x2="5" y2="15"');
  });

  describe('bead weaving', () => {
    const weave = (beadStitch: 'peyote' | 'brick') =>
      makePattern({
        type: 'bead_weaving',
        grid: encodeGrid([
          [0, 0],
          [0, null],
        ]),
        meta: { createdFrom: 'blank', beadStitch },
      });
    const rects = (svg: string) =>
      [
        ...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx/g),
      ].map((m) => m.slice(1).map(Number));

    it('peyote: rounded beads 1.6/1.3 tall, the second column half a bead lower', () => {
      const svg = buildChartSvg(weave('peyote'), { cellSize: 13 });
      // 2 beads wide (26 px); 2.5 beads of 16 px tall (40 px)
      expect(svg).toContain('width="26" height="40"');
      const [a, b, c] = rects(svg);
      expect(b[1] - a[1]).toBeCloseTo(8);
      expect(c[1] - a[1]).toBeCloseTo(16);
      expect(b[0] - a[0]).toBeCloseTo(13);
      expect(svg).toContain('<polyline');
    });

    it('brick: wide beads, the second row half a bead to the right', () => {
      const svg = buildChartSvg(weave('brick'), { cellSize: 16 });
      expect(svg).toContain('width="40" height="26"');
      const [a, , c] = rects(svg);
      expect(c[0] - a[0]).toBeCloseTo(8);
      expect(c[1] - a[1]).toBeCloseTo(13);
    });
  });

  describe('hexagon and round pegboards', () => {
    /** A fuse-bead board `across` pegs wide, every cell painted (off-board cells too). */
    const board = (boardShape: 'hexagon' | 'round', across: number, height = across) =>
      makePattern({
        type: 'fuse_bead',
        width: across,
        height,
        grid: encodeGrid(
          Array.from({ length: height }, () => Array.from({ length: across }, () => 0)),
        ),
        meta: { createdFrom: 'blank', boardShape, boardPegs: across },
      });

    it('draws a round bead on every real peg only, and the hexagon outline', () => {
      const svg = buildChartSvg(board('hexagon', 5), { cellSize: 10 });
      expect(svg.match(/<circle /g)).toHaveLength(19);
      expect(svg.match(/<polygon /g)).toHaveLength(1);
      expect(svg).not.toContain('<rect x="0" y="0" width="10"');
      // 5.5 pegs wide, 5 rows 0.866 apart
      expect(svg).toContain('width="55" height="43.3"');
    });

    it('round board: 37 pegs on a 7-across board', () => {
      const svg = buildChartSvg(board('round', 7, 9), { cellSize: 10 });
      expect(svg.match(/<circle /g)).toHaveLength(37);
    });

    it('a square fuse-bead board is unchanged', () => {
      const square = makePattern({ type: 'fuse_bead', meta: { createdFrom: 'blank' } });
      expect(buildChartSvg(square, { cellSize: 10 })).not.toContain('<circle');
    });
  });
});
