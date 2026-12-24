import type { PaletteEntry } from '@hobbygrid/types';
import { confettiMap, pegboardLattice } from '@hobbygrid/types';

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
  confettiHeat: ['HEAT0', 'HEAT1', 'HEAT2', 'HEAT3'],
  confettiMark: '#MARK',
  confettiMarkFill: '#MARKFILL',
  confettiFocus: '#FOCUS',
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
    ellipse: jest.fn(),
    rect: jest.fn(),
    strokeRect: jest.fn(),
    roundRect: jest.fn(),
    arcTo: jest.fn(),
    strokeText: jest.fn(),
    lineJoin: '',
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

  it('renderAll draws wider-than-tall cells when given a cell aspect (knit stitches)', () => {
    const { ctx, fillRectCalls, clearRectCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'block', cellAspect: 1.5 }));

    // 20px tall, 30px wide: the empty cell starts at x = 30.
    expect(clearRectCalls[0]).toEqual({ x: 0, y: 0, w: 60, h: 20 });
    expect(fillRectCalls.find((c) => c.x === 0 && c.y === 0)).toMatchObject({
      w: 30,
      h: 20,
      fillStyle: '#FF0000',
    });
    expect(fillRectCalls.find((c) => c.x === 30 && c.y === 0)).toMatchObject({
      w: 30,
      h: 20,
      fillStyle: theme.emptyCellFill,
    });
  });

  it('renderCell repaints one wide cell at its scaled position', () => {
    const { ctx, clearRectCalls } = createMockCtx();
    service.renderCell(ctx, baseParams({ cellAspect: 1.4, cellSize: 10 }), 1, 0);
    expect(clearRectCalls).toEqual([{ x: 14, y: 0, w: 14, h: 10 }]);
  });

  it('keeps square cells when no aspect is given', () => {
    const { ctx, fillRectCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'block' }));
    expect(fillRectCalls.find((c) => c.x === 0 && c.y === 0)).toMatchObject({ w: 20, h: 20 });
  });

  it('renderAll draws a rounded tuft in the palette colour on pale canvas in pile mode', () => {
    const { ctx, fillRectCalls, fillPathCalls } = createMockCtx();
    service.renderAll(ctx, baseParams({ mode: 'pile', grid: [Int16Array.from([0])], width: 1 }));

    expect(fillRectCalls.find((c) => c.x === 0 && c.y === 0)?.fillStyle).toBe(
      theme.paintedCellFill,
    );
    expect(ctx.roundRect).toHaveBeenCalledWith(0.8, 0.8, 18.4, 18.4, expect.any(Number));
    expect(fillPathCalls.map((c) => c.fillStyle)).toContain('#FF0000');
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

  it('renderAll draws square drills by default and round ones when asked, on a neutral backing', () => {
    const square = createMockCtx();
    service.renderAll(
      square.ctx,
      baseParams({ mode: 'diamond', grid: [Int16Array.from([0])], width: 1 }),
    );
    const backing = square.fillRectCalls.find((c) => c.x === 0 && c.y === 0);
    expect(backing?.fillStyle).toBe(theme.paintedCellFill);
    expect(square.fillPathCalls).toContainEqual({ fillStyle: '#FF0000' });
    expect(square.ctx.rect).toHaveBeenCalled();
    expect(square.ctx.ellipse).not.toHaveBeenCalled();

    const round = createMockCtx();
    service.renderAll(
      round.ctx,
      baseParams({ mode: 'diamond', grid: [Int16Array.from([0])], width: 1, drillShape: 'round' }),
    );
    expect(round.fillPathCalls).toContainEqual({ fillStyle: '#FF0000' });
    expect(round.ctx.ellipse).toHaveBeenCalled();
    expect(round.ctx.rect).not.toHaveBeenCalled();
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

  describe('fused mode (ironed fuse beads)', () => {
    it('draws each bead as a rounded square filling its cell, with a small hole', () => {
      const { ctx, fillPathCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({ mode: 'fused', grid: [Int16Array.from([0])], width: 1, cellSize: 20 }),
      );
      expect(ctx.roundRect).toHaveBeenCalledWith(0, 0, 20, 20, expect.closeTo(5.6, 5));
      expect(ctx.arc).toHaveBeenCalledWith(10, 10, expect.closeTo(1.4, 5), 0, Math.PI * 2);
      expect(fillPathCalls.map((c) => c.fillStyle)).toEqual(['#FF0000', theme.paintedCellFill]);
    });

    it('draws no grid lines over the melted piece', () => {
      const { ctx, strokeCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({
          mode: 'fused',
          width: 12,
          height: 1,
          grid: [new Int16Array(12).fill(0)],
          boldEvery: 10,
        }),
      );
      expect(
        strokeCalls.filter(
          (c) => c.strokeStyle === theme.gridLine || c.strokeStyle === theme.gridLineBold,
        ),
      ).toHaveLength(0);
    });
  });

  describe('tile mode (mosaics)', () => {
    it('fills the cell with grout, then the tile inset by half the gap each side', () => {
      const { ctx, fillRectCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({
          mode: 'tile',
          grid: [Int16Array.from([0])],
          width: 1,
          cellSize: 22,
          tile: { groutColor: '#2b2927', groutFraction: 2 / 22 },
        }),
      );
      // 20 mm tile + 2 mm grout at 22 px a cell: 1 px of grout each side.
      expect(fillRectCalls).toContainEqual({ x: 0, y: 0, w: 22, h: 22, fillStyle: '#2b2927' });
      const tile = fillRectCalls.find((c) => c.fillStyle === '#FF0000');
      expect(tile?.x).toBeCloseTo(1);
      expect(tile?.w).toBeCloseTo(20);
    });

    it('draws only the bold sheet edges, not thin lines over the grout', () => {
      const { ctx, strokeCalls } = createMockCtx();
      service.renderAll(
        ctx,
        baseParams({
          mode: 'tile',
          width: 16,
          height: 1,
          grid: [new Int16Array(16).fill(0)],
          boldEvery: 15,
        }),
      );
      expect(strokeCalls.filter((c) => c.strokeStyle === theme.gridLine)).toHaveLength(0);
      // Columns 0 and 15, rows 0 (row 1 is not a multiple of 15).
      expect(strokeCalls.filter((c) => c.strokeStyle === theme.gridLineBold)).toHaveLength(3);
    });

    it('falls back to mid-grey grout without settings', () => {
      const { ctx, fillRectCalls } = createMockCtx();
      service.renderAll(ctx, baseParams({ mode: 'tile', grid: [Int16Array.from([1])], width: 1 }));
      expect(fillRectCalls[0].fillStyle).toBe('#9b9893');
    });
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

  describe('filet mode', () => {
    it('draws painted cells as solid ink blocks whatever the thread colour', () => {
      const { ctx, fillRectCalls } = createMockCtx();
      service.renderAll(ctx, baseParams({ mode: 'filet' }));
      expect(fillRectCalls.find((c) => c.x === 0 && c.y === 0)?.fillStyle).toBe(theme.symbolText);
    });

    it('draws empty cells as open mesh: a small hollow square', () => {
      const { ctx } = createMockCtx();
      service.renderAll(ctx, baseParams({ mode: 'filet' }));
      // Only the empty cell (x = 20..40) gets a mesh square, 8 px centred in it.
      expect(ctx.strokeRect).toHaveBeenCalledTimes(1);
      expect(ctx.strokeRect).toHaveBeenCalledWith(26, 6, 8, 8);
    });

    it('draws no mesh in other modes', () => {
      const { ctx } = createMockCtx();
      service.renderAll(ctx, baseParams({ mode: 'block' }));
      expect(ctx.strokeRect).not.toHaveBeenCalled();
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

    it('writes cell labels (C2C row numbers) centred in their cells', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderLines(
        mock.ctx,
        lineParams({
          lines: [],
          cellLabels: [
            { x: 3, y: 3, text: '1' },
            { x: 0, y: 1, text: '7' },
          ],
        }),
      );
      expect(mock.fillTextCalls.map((c) => c.text)).toEqual(['1', '7']);
      expect(mock.ctx.fillText).toHaveBeenCalledWith('1', 35, 36);
      expect(mock.ctx.strokeText).toHaveBeenCalledTimes(2);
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

  describe('mirrored (fuse beads, as ironed)', () => {
    it('draws each pattern cell in the opposite column', () => {
      const { ctx, fillRectCalls } = createMockCtx();
      // Pattern: painted cell at x=0, empty at x=1.
      service.renderAll(ctx, baseParams({ mode: 'block', mirror: true }));
      expect(fillRectCalls.find((c) => c.x === 20 && c.y === 0)?.fillStyle).toBe('#FF0000');
      expect(fillRectCalls.find((c) => c.x === 0 && c.y === 0)?.fillStyle).toBe(
        theme.emptyCellFill,
      );
    });

    it('repaints a single cell where it is drawn', () => {
      const { ctx, clearRectCalls } = createMockCtx();
      const params = baseParams({
        width: 5,
        height: 5,
        grid: Array.from({ length: 5 }, () => Int16Array.from([0, -1, -1, -1, -1])),
        mirror: true,
      });
      service.renderCell(ctx, params, 1, 3);
      expect(clearRectCalls).toEqual([{ x: 60, y: 60, w: 20, h: 20 }]);
    });

    it('keeps bold board guides on the real board edges, counted from the pattern edge', () => {
      const mock = createMockCtx();
      const vertical: Array<{ x: number; bold: boolean }> = [];
      (mock.ctx as unknown as { moveTo: jest.Mock }).moveTo = jest.fn((x: number, y: number) => {
        if (y === 0 && mock.ctx.strokeStyle !== '#CENTER')
          vertical.push({ x, bold: mock.ctx.strokeStyle === theme.gridLineBold });
      });
      // 5 wide, a board every 2 pegs: pattern lines 0, 2, 4 are bold.
      service.renderAll(
        mock.ctx,
        baseParams({
          width: 5,
          height: 1,
          grid: [new Int16Array(5).fill(-1)],
          boldEvery: 2,
          mirror: true,
        }),
      );
      const boldX = vertical
        .filter((v) => v.bold)
        .map((v) => v.x)
        .sort((a, b) => a - b);
      // Pattern line i is drawn at (5 - i) * 20: lines 4, 2, 0 -> 20, 60, 100. The
      // horizontal top line also starts at (0, 0) and is bold, so 0 appears too.
      expect(boldX).toEqual([0, 20, 60, 100]);
    });

    it('moves numbers with their cells but does not mirror the text itself', () => {
      const mock = createMockCtx();
      service.renderAll(
        mock.ctx,
        baseParams({
          mode: 'paint-by-number',
          grid: [Int16Array.from([0, 1])],
          width: 2,
          cellSize: 10,
          mirror: true,
        }),
      );
      // Region of colour 2 is pattern cell (1, 0), drawn in the left column.
      expect(mock.ctx.fillText).toHaveBeenCalledWith('2', 5, expect.any(Number));
      expect(mock.ctx.fillText).toHaveBeenCalledWith('1', 15, expect.any(Number));
    });

    it('mirrors lines, previews and markers on the overlay', () => {
      const mock = createMockCtx();
      service.renderLines(mock.ctx, {
        width: 4,
        height: 4,
        cellSize: 10,
        lines: [{ x1: 0, y1: 4, x2: 1, y2: 4, paletteIndex: 0 }],
        palette,
        marker: { x: 1, y: 0 },
        mirror: true,
      });
      expect(mock.ctx.moveTo).toHaveBeenCalledWith(40, 40);
      expect(mock.ctx.lineTo).toHaveBeenCalledWith(30, 40);
      expect(mock.ctx.arc).toHaveBeenCalledWith(30, 0, expect.any(Number), 0, Math.PI * 2);
    });
  });

  describe('renderConfetti', () => {
    // 4x2 grid, blocks of 2: the 1 at (1,0) and the 2 at (3,1) are lone stitches.
    const grid = [Int16Array.from([0, 1, 0, 0]), Int16Array.from([0, 0, -1, 2])];
    const map = confettiMap(grid, 4, 2, 2);
    const params = { width: 4, height: 2, cellSize: 10, theme };

    it('tints blocks by density, marks each lone stitch and leaves clean blocks alone', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderConfetti(mock.ctx, { ...params, map });
      expect(mock.clearRectCalls).toEqual([{ x: 0, y: 0, w: 40, h: 20 }]);
      // block (0,0): 1 lone of 4 stitches = 25% -> step 2; block (2,0): 1 of 3 = 33% -> step 3
      expect(mock.fillRectCalls).toEqual([
        { x: 0, y: 0, w: 20, h: 20, fillStyle: 'HEAT2' },
        { x: 20, y: 0, w: 20, h: 20, fillStyle: 'HEAT3' },
      ]);
      // one dot per lone stitch, centred in its cell, drawn as one path
      expect(mock.ctx.arc).toHaveBeenCalledTimes(2);
      expect(mock.ctx.arc).toHaveBeenCalledWith(15, 5, expect.any(Number), 0, Math.PI * 2);
      expect(mock.ctx.arc).toHaveBeenCalledWith(35, 15, expect.any(Number), 0, Math.PI * 2);
      expect(mock.fillPathCalls).toEqual([{ fillStyle: '#MARKFILL' }]);
      expect(mock.strokeCalls.map((c) => c.strokeStyle)).toEqual(['#MARK']);
    });

    it('draws nothing but a clear when the overlay is off', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderConfetti(mock.ctx, { ...params, map: null });
      expect(mock.clearRectCalls).toHaveLength(1);
      expect(mock.fillRectCalls).toEqual([]);
      expect(mock.ctx.arc).not.toHaveBeenCalled();
    });

    it('skips a map computed for another grid size (mid-resize)', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderConfetti(mock.ctx, { ...params, width: 5, map });
      expect(mock.fillRectCalls).toEqual([]);
    });

    it('outlines the focused area', () => {
      const mock = createMockCtx();
      new GridRenderingService().renderConfetti(mock.ctx, {
        ...params,
        map: null,
        focus: { x: 2, y: 0, width: 2, height: 2 },
      });
      expect(mock.ctx.strokeRect).toHaveBeenCalledWith(21, 1, 18, 18);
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
