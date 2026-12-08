import type { PaletteEntry } from '@hobbygrid/types';
import { pegboardLattice } from '@hobbygrid/types';

import type { GridTheme } from './grid-render-math';
import type { GridRenderParams } from './grid-rendering.service';
import { GridRenderingService } from './grid-rendering.service';

const theme: GridTheme = {
  emptyCellFill: '#EEEEEE',
  paintedCellFill: '#FFFFFF',
  gridLine: '#CCCCCC',
  gridLineBold: '#888888',
  symbolText: '#000000',
  centerLine: '#CENTER',
  doneOverlay: 'DONE',
  dimOverlay: 'DIM',
  regionLine: '#REGION',
  regionText: '#REGTXT',
};

const palette: PaletteEntry[] = [
  { index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
  { index: 1, symbol: 'B', color: { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 } } },
];

function createMockCtx() {
  const fillRectCalls: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> =
    [];
  const clearRectCalls: Array<{ x: number; y: number; w: number; h: number }> = [];
  const fillTextCalls: Array<{ text: string; fillStyle: string }> = [];
  const strokeCalls: Array<{ strokeStyle: string; lineWidth: number; alpha?: number }> = [];
  const fillPathCalls: Array<{ fillStyle: string }> = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect: jest.fn((x: number, y: number, w: number, h: number) =>
      fillRectCalls.push({ x, y, w, h, fillStyle: ctx.fillStyle }),
    ),
    clearRect: jest.fn((x: number, y: number, w: number, h: number) =>
      clearRectCalls.push({ x, y, w, h }),
    ),
    fillText: jest.fn((text: string) => fillTextCalls.push({ text, fillStyle: ctx.fillStyle })),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    closePath: jest.fn(),
    stroke: jest.fn(() =>
      strokeCalls.push({
        strokeStyle: ctx.strokeStyle,
        lineWidth: ctx.lineWidth,
        alpha: ctx.globalAlpha,
      }),
    ),
    fill: jest.fn(() => fillPathCalls.push({ fillStyle: ctx.fillStyle })),
    setLineDash: jest.fn(),
    arc: jest.fn(),
    arcTo: jest.fn(),
    lineCap: '',
    globalAlpha: 1,
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    fillRectCalls,
    clearRectCalls,
    fillTextCalls,
    strokeCalls,
    fillPathCalls,
  };
}

function baseParams(overrides: Partial<GridRenderParams> = {}): GridRenderParams {
  return {
    grid: [Int16Array.from([0, -1])],
    width: 2,
    height: 1,
    palette,
    mode: 'block',
    cellSize: 20,
    theme,
    ...overrides,
  };
}

describe('GridRenderingService', () => {
  let service: GridRenderingService;

  beforeEach(() => {
    service = new GridRenderingService();
  });

  it('renderAll fills a painted cell with its palette hex in block mode', () => {
    const { ctx, fillRectCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'block' }));

    const paintedCell = fillRectCalls.find((c) => c.x === 0 && c.y === 0);
    expect(paintedCell?.fillStyle).toBe('#FF0000');
  });

  it('renderAll fills an empty cell with the theme empty-cell color', () => {
    const { ctx, fillRectCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'block' }));

    const emptyCell = fillRectCalls.find((c) => c.x === 20 && c.y === 0);
    expect(emptyCell?.fillStyle).toBe(theme.emptyCellFill);
  });

  it('renderAll draws two crossing strokes per painted cell in x-stitch mode', () => {
    const { ctx, strokeCalls } = createMockCtx();
    service.renderAll(
      ctx,
      baseParams({ mode: 'x-stitch', grid: [Int16Array.from([0])], width: 1 }),
    );

    const cellStroke = strokeCalls.find((c) => c.strokeStyle === '#FF0000');
    expect(cellStroke).toBeDefined();
  });

  it('renderAll fills a rhombus path with the palette hex in diamond mode, on a neutral backing', () => {
    const { ctx, fillRectCalls, fillPathCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'diamond', grid: [Int16Array.from([0])], width: 1 }));

    const backing = fillRectCalls.find((c) => c.x === 0 && c.y === 0);
    expect(backing?.fillStyle).toBe(theme.paintedCellFill);
    expect(fillPathCalls).toContainEqual({ fillStyle: '#FF0000' });
  });

  it('renderAll draws the palette symbol glyph in symbol mode', () => {
    const { ctx, fillTextCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'symbol', grid: [Int16Array.from([1])], width: 1 }));

    expect(fillTextCalls).toContainEqual({ text: 'B', fillStyle: '#00FF00' });
  });

  it('renderAll draws the 1-based index in number mode', () => {
    const { ctx, fillTextCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'number', grid: [Int16Array.from([1])], width: 1 }));

    expect(fillTextCalls.some((c) => c.text === '2')).toBe(true);
  });

  it('renderAll does not draw a glyph for an empty cell', () => {
    const { ctx, fillTextCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'symbol', grid: [Int16Array.from([-1])], width: 1 }));

    expect(fillTextCalls).toHaveLength(0);
  });

  it('renderCell only clears the region for the single requested cell, not the full grid', () => {
    const { ctx, clearRectCalls } = createMockCtx();
    const params = baseParams({
      width: 5,
      height: 5,
      grid: Array.from({ length: 5 }, () => Int16Array.from([0, -1, -1, -1, -1])),
    });

    service.renderCell(ctx, params, 2, 3);

    expect(clearRectCalls).toEqual([{ x: 40, y: 60, w: 20, h: 20 }]);
  });

  it('draws bold grid lines every 10th line and thin lines otherwise', () => {
    const { ctx, strokeCalls } = createMockCtx();
    service.renderAll(
      ctx,
      baseParams({ width: 11, height: 1, grid: [new Int16Array(11).fill(-1)] }),
    );

    const boldStrokes = strokeCalls.filter((c) => c.strokeStyle === theme.gridLineBold);
    const thinStrokes = strokeCalls.filter((c) => c.strokeStyle === theme.gridLine);
    expect(boldStrokes.length).toBeGreaterThan(0);
    expect(thinStrokes.length).toBeGreaterThan(0);
  });

  describe('stitching, highlight, centre and paint-by-number', () => {
    const base = (overrides: Partial<GridRenderParams> = {}): GridRenderParams => ({
      grid: [Int16Array.from([0, 1]), Int16Array.from([0, 0])],
      width: 2,
      height: 2,
      palette,
      mode: 'block',
      cellSize: 10,
      theme,
      ...overrides,
    });

    it('overlays done stitches', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderAll(
        mock.ctx,
        base({ progress: [Int16Array.from([1, 0]), Int16Array.from([0, 0])] }),
      );
      expect(mock.fillRectCalls.filter((c) => c.fillStyle === 'DONE')).toHaveLength(1);
    });

    it('dims every other color while one is highlighted', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderAll(mock.ctx, base({ highlightIndex: 0 }));
      const dimmed = mock.fillRectCalls.filter((c) => c.fillStyle === 'DIM');
      expect(dimmed).toHaveLength(1);
      expect(dimmed[0]).toMatchObject({ x: 10, y: 0 });
    });

    it('draws centre lines only when asked', () => {
      const without = createMockCtx();
      new GridRenderingService().renderAll(without.ctx, base());
      expect(without.strokeCalls.some((c) => c.strokeStyle === '#CENTER')).toBe(false);

      const withCenter = createMockCtx();
      new GridRenderingService().renderAll(withCenter.ctx, base({ showCenter: true }));
      expect(withCenter.strokeCalls.some((c) => c.strokeStyle === '#CENTER')).toBe(true);
    });

    it('redraws the centre line through a single repainted cell', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderCell(mock.ctx, base({ showCenter: true }), 1, 1);
      expect(mock.strokeCalls.some((c) => c.strokeStyle === '#CENTER')).toBe(true);
    });

    it('paint-by-number: white cells, region outlines, one number per region', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderAll(mock.ctx, base({ mode: 'paint-by-number' }));
      // 2 regions: the three 0-cells (connected) and the single 1-cell
      expect(mock.fillTextCalls.map((c) => c.text).sort()).toEqual(['1', '2']);
      expect(mock.strokeCalls.some((c) => c.strokeStyle === '#REGION')).toBe(true);
      expect(mock.fillRectCalls.some((c) => c.fillStyle === '#FF0000')).toBe(false);
    });

    it('paint-by-number: a painted (done) region shows its color and drops its number', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderAll(
        mock.ctx,
        base({
          mode: 'paint-by-number',
          progress: [Int16Array.from([0, 1]), Int16Array.from([0, 0])],
        }),
      );
      expect(mock.fillRectCalls.some((c) => c.fillStyle === '#00FF00')).toBe(true);
      expect(mock.fillTextCalls.map((c) => c.text)).toEqual(['1']);
    });
  });

  describe('renderLines', () => {
    const lineParams = (overrides = {}) => ({
      width: 4,
      height: 4,
      cellSize: 10,
      lines: [
        { x1: 0, y1: 0, x2: 2, y2: 2, paletteIndex: 0 },
        { x1: 0, y1: 4, x2: 4, y2: 4, paletteIndex: 1 },
      ],
      palette,
      ...overrides,
    });

    it('strokes each line in its palette color', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderLines(mock.ctx, lineParams());
      expect(mock.strokeCalls.map((c) => c.strokeStyle)).toEqual(['#FF0000', '#00FF00']);
      expect(mock.ctx.moveTo).toHaveBeenCalledWith(0, 40);
      expect(mock.ctx.lineTo).toHaveBeenCalledWith(40, 40);
    });

    it('fades other colors while one is highlighted', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderLines(mock.ctx, lineParams({ highlightIndex: 1 }));
      expect(mock.strokeCalls.map((c) => c.alpha)).toEqual([0.25, 1]);
    });

    it('draws a dashed preview and a snap marker', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderLines(
        mock.ctx,
        lineParams({
          lines: [],
          preview: { from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, color: '#123456' },
          marker: { x: 1, y: 0 },
        }),
      );
      expect(mock.strokeCalls.map((c) => c.strokeStyle)).toEqual(['#123456']);
      expect(mock.ctx.setLineDash).toHaveBeenCalledWith([3, 2]);
      expect(mock.ctx.arc).toHaveBeenCalled();
    });

    it('draws partial stitches under the lines: dark edges first, then thread colours', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderLines(
        mock.ctx,
        lineParams({
          lines: [{ x1: 0, y1: 0, x2: 1, y2: 0, paletteIndex: 1 }],
          partials: [
            { x: 1, y: 1, part: 'half-up', paletteIndex: 0 },
            { x: 2, y: 2, part: 'quarter-br', paletteIndex: 1 },
          ],
        }),
      );
      const styles = mock.strokeCalls.map((c) => c.strokeStyle);
      expect(styles.slice(0, 2).every((s) => String(s).startsWith('rgba'))).toBe(true);
      expect(styles.slice(2)).toEqual(['#FF0000', '#00FF00', '#00FF00']); // partials, then the line
      // "/" in cell (1,1) runs from its bottom-left (10,20) to its top-right (20,10)
      expect(mock.ctx.moveTo).toHaveBeenCalledWith(10, 20);
      expect(mock.ctx.lineTo).toHaveBeenCalledWith(20, 10);
      // quarter from the bottom-right corner of cell (2,2) to its centre
      expect(mock.ctx.moveTo).toHaveBeenCalledWith(30, 30);
      expect(mock.ctx.lineTo).toHaveBeenCalledWith(25, 25);
    });
  });

  describe('staggered seed-bead lattice', () => {
    const peyote = { offset: 'columns' as const, cellAspect: 1.25 };
    const brick = { offset: 'rows' as const, cellAspect: 0.8 };

    /** Bead path starts (moveTo(left + r, top)), with the fill each bead got. */
    function beadStarts(ctx: CanvasRenderingContext2D) {
      const moveTo = ctx.moveTo as jest.Mock;
      const arcTo = ctx.arcTo as jest.Mock;
      // every bead path is moveTo followed by four arcTo corners
      return moveTo.mock.calls
        .map((call, i) => ({ call, order: moveTo.mock.invocationCallOrder[i] }))
        .filter(({ order }) => arcTo.mock.invocationCallOrder.includes(order + 1))
        .map(({ call }) => ({ x: call[0] as number, y: call[1] as number }));
    }

    it('draws peyote beads as rounded rectangles, odd columns half a bead lower', () => {
      const { ctx, fillPathCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({
          mode: 'seed-bead',
          grid: [Int16Array.from([0, 1]), Int16Array.from([1, 0])],
          width: 2,
          height: 2,
          lattice: peyote,
        }),
      );
      const starts = beadStarts(ctx);
      expect(starts).toHaveLength(4);
      // cellSize 20: beads are 20 wide, 25 tall; column 1 starts 12.5 px lower
      const [a, b, c, d] = starts; // (0,0) (1,0) (0,1) (1,1)
      expect(b.y - a.y).toBeCloseTo(12.5);
      expect(c.y - a.y).toBeCloseTo(25);
      expect(d.y - b.y).toBeCloseTo(25);
      expect(b.x - a.x).toBeCloseTo(20);
      expect(fillPathCalls.map((f) => f.fillStyle)).toEqual([
        '#FF0000',
        '#00FF00',
        '#00FF00',
        '#FF0000',
      ]);
      // the canvas is cleared to the lattice's extent (2.5 beads tall)
      expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 40, 62.5);
    });

    it('draws brick beads with odd rows half a bead to the right', () => {
      const { ctx } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({
          mode: 'seed-bead',
          grid: [Int16Array.from([0, 0]), Int16Array.from([0, 0])],
          width: 2,
          height: 2,
          lattice: brick,
        }),
      );
      const [a, , c] = beadStarts(ctx);
      expect(c.x - a.x).toBeCloseTo(10);
      expect(c.y - a.y).toBeCloseTo(16);
    });

    it('symbol mode draws the glyph in the bead colour on a pale bead', () => {
      const { ctx, fillTextCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({ mode: 'symbol', lattice: peyote, grid: [Int16Array.from([1, -1])] }),
      );
      expect(fillTextCalls).toEqual([{ text: 'B', fillStyle: '#00FF00' }]);
    });

    it('draws bold guides as polylines along the bead edges', () => {
      const { ctx, strokeCalls } = createMockCtx();
      service.renderAll(ctx, baseParams({ mode: 'seed-bead', lattice: peyote }));
      expect(strokeCalls.some((c) => c.strokeStyle === theme.gridLineBold)).toBe(true);
    });

    it('renderCell repaints only that bead (plus guides)', () => {
      const { ctx, fillPathCalls } = createMockCtx();
      service.renderCell(
        ctx,
        baseParams({ mode: 'seed-bead', lattice: peyote, grid: [Int16Array.from([0, 1])] }),
        1,
        0,
      );
      expect(fillPathCalls.map((f) => f.fillStyle)).toEqual(['#00FF00']);
      // background behind bead (1, 0): 20 px in, half a 25 px bead down
      expect(ctx.fillRect).toHaveBeenCalledWith(20, 12.5, 20, 25);
    });
  });

  describe('hexagon pegboard', () => {
    const hex = pegboardLattice('hexagon');
    /** 5 across, every cell painted with colour 0 (the off-board ones too). */
    const full = () => Array.from({ length: 5 }, () => Int16Array.from([0, 0, 0, 0, 0]));

    /** Bead circles: arc calls with the bead radius (0.45 x 20 px). */
    function beadCentres(ctx: CanvasRenderingContext2D) {
      return (ctx.arc as jest.Mock).mock.calls
        .filter((call) => call[2] === 9)
        .map((call) => ({ x: call[0] as number, y: call[1] as number }));
    }

    it('draws a round bead on each of the 19 pegs, rows sqrt(3)/2 apart', () => {
      const { ctx } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({ mode: 'bead', grid: full(), width: 5, height: 5, lattice: hex }),
      );
      const centres = beadCentres(ctx);
      expect(centres).toHaveLength(19);
      // first peg of row 0 is x=1: centre (30, 8.66); first of row 1 is x=0, half a peg right
      expect(centres[0].x).toBeCloseTo(30);
      expect(centres[0].y).toBeCloseTo((10 * Math.sqrt(3)) / 2);
      expect(centres[3].x).toBeCloseTo(20);
      expect(centres[3].y - centres[0].y).toBeCloseTo((20 * Math.sqrt(3)) / 2);
      // a fuse bead's hole in every bead
      expect((ctx.arc as jest.Mock).mock.calls.filter((c) => c[2] === 20 * 0.16)).toHaveLength(19);
    });

    it('draws the board outline as a closed hexagon', () => {
      const { ctx, strokeCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({ mode: 'bead', grid: full(), width: 5, height: 5, lattice: hex }),
      );
      expect(ctx.closePath).toHaveBeenCalled();
      // six corners: one moveTo, six lineTo for the outline (beads use arc only)
      expect((ctx.lineTo as jest.Mock).mock.calls).toHaveLength(6);
      expect(strokeCalls.some((c) => c.strokeStyle === theme.gridLineBold)).toBe(true);
    });

    it('renderCell on a missing peg draws no bead', () => {
      const { ctx } = createMockCtx();
      service.renderCell(
        ctx,
        baseParams({ mode: 'bead', grid: full(), width: 5, height: 5, lattice: hex }),
        0,
        0,
      );
      expect(beadCentres(ctx)).toHaveLength(0);
    });
  });
});
