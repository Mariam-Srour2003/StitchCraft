import { Injectable } from '@angular/core';

import {
  Backstitch,
  computeRegions,
  isRegionEdge,
  PaletteEntry,
  PART_SEGMENT,
  PartialStitch,
  RegionMap,
} from '@hobbygrid/types';

import {
  colorHexForCell,
  glyphForMode,
  GridTheme,
  isBoldGridLine,
  RenderMode,
} from './grid-render-math';

export interface GridRenderParams {
  /** Decoded grid rows; a cell value of -1 (EMPTY_CELL from @hobbygrid/types) means unpainted. */
  grid: readonly (Int16Array | number[])[];
  width: number;
  height: number;
  palette: readonly PaletteEntry[];
  mode: RenderMode;
  cellSize: number;
  theme: GridTheme;
  /** Stitching progress rows (1 = done). Done stitches get an overlay; in paint-by-number they reveal their color. */
  progress?: readonly (Int16Array | number[])[];
  /** When set, every other color is dimmed so this one stands out. */
  highlightIndex?: number | null;
  /** Draw centre-line markers. */
  showCenter?: boolean;
  /** Precomputed regions for paint-by-number mode; computed on demand when omitted. */
  regions?: RegionMap;
  /** Every how many cells to draw a bold guide line (default 10; a pegboard's width for beads). */
  boldEvery?: number;
  /**
   * One cell's width / height (default 1, square). `cellSize` is the cell's
   * height; a knit stitch, wider than tall, is `cellSize * cellAspect` wide.
   */
  cellAspect?: number;
}

export interface LineRenderParams {
  width: number;
  height: number;
  cellSize: number;
  lines: readonly Backstitch[];
  /** Half and quarter stitches, drawn under the lines. */
  partials?: readonly PartialStitch[];
  palette: readonly PaletteEntry[];
  /** When set, lines in other colors are faded so this color's lines stand out. */
  highlightIndex?: number | null;
  /** The line being dragged right now, drawn dashed. */
  preview?: { from: { x: number; y: number }; to: { x: number; y: number }; color: string } | null;
  /** A grid corner to mark (where the next line will snap). */
  marker?: { x: number; y: number } | null;
  markerColor?: string;
  /** One cell's width / height, as in GridRenderParams. */
  cellAspect?: number;
  /** Small numbers drawn over cells, e.g. the C2C row number at the start of each diagonal. */
  cellLabels?: readonly CellLabel[];
}

/** A short label drawn in one cell, over the chart. */
export interface CellLabel {
  x: number;
  y: number;
  text: string;
}

/** A cell's width and height in pixels. */
export function cellBox(params: { cellSize: number; cellAspect?: number }): {
  cw: number;
  ch: number;
} {
  return { cw: params.cellSize * (params.cellAspect ?? 1), ch: params.cellSize };
}

/**
 * Pure canvas-drawing layer for the pattern grid. Owns no business rules and
 * no Angular change detection - it just paints pixels given a snapshot of
 * state. `grid-canvas` decides *when* to call `renderAll` (full redraw: on
 * load, resize, mode/zoom change, and every change in paint-by-number mode,
 * whose region outlines depend on neighbours) vs `renderCell` (single-cell
 * repaint during an active paint stroke, so a 200x200 grid doesn't get fully
 * redrawn on every pointermove).
 */
@Injectable({ providedIn: 'root' })
export class GridRenderingService {
  renderAll(ctx: CanvasRenderingContext2D, params: GridRenderParams): void {
    const { width, height } = params;
    const { cw, ch } = cellBox(params);
    ctx.clearRect(0, 0, width * cw, height * ch);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        this.paintCellBody(ctx, params, x, y);
      }
    }
    this.drawGridLines(ctx, params);
    if (params.mode === 'paint-by-number') {
      this.drawRegions(ctx, params, params.regions ?? computeRegions(params.grid, width, height));
    }
    if (params.showCenter) this.drawCenterLines(ctx, params);
  }

  /** Repaints a single cell and the grid-line segments bordering it. */
  renderCell(ctx: CanvasRenderingContext2D, params: GridRenderParams, x: number, y: number): void {
    const { cw, ch } = cellBox(params);
    ctx.clearRect(x * cw, y * ch, cw, ch);
    this.paintCellBody(ctx, params, x, y);
    this.drawCellBorder(ctx, params, x, y);
    if (params.showCenter) this.drawCenterLines(ctx, params, x, y);
  }

  private paintCellBody(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    x: number,
    y: number,
  ): void {
    const { mode, palette, theme, grid } = params;
    const { cw, ch } = cellBox(params);
    const paletteIndex = grid[y][x];
    const left = x * cw;
    const top = y * ch;

    if (paletteIndex < 0) {
      ctx.fillStyle = theme.emptyCellFill;
      ctx.fillRect(left, top, cw, ch);
      if (mode === 'filet') this.paintOpenMesh(ctx, params, left, top);
      return;
    }

    const hex = colorHexForCell(paletteIndex, palette) ?? theme.emptyCellFill;
    const done = params.progress?.[y]?.[x] === 1;

    this.paintStitch(ctx, params, hex, paletteIndex, left, top, done);

    if (done && mode !== 'paint-by-number') {
      ctx.fillStyle = theme.doneOverlay;
      ctx.fillRect(left, top, cw, ch);
    }
    const highlight = params.highlightIndex;
    if (highlight !== null && highlight !== undefined && highlight !== paletteIndex) {
      ctx.fillStyle = theme.dimOverlay;
      ctx.fillRect(left, top, cw, ch);
    }
  }

  private paintStitch(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    hex: string,
    paletteIndex: number,
    left: number,
    top: number,
    done: boolean,
  ): void {
    const { mode, palette, theme } = params;
    const { cw, ch } = cellBox(params);
    // Square-cell sizes (line widths, glyphs, round beads) follow the shorter side.
    const cellSize = Math.min(cw, ch);

    if (mode === 'block') {
      ctx.fillStyle = hex;
      ctx.fillRect(left, top, cw, ch);
      return;
    }

    if (mode === 'filet') {
      // A filled block, drawn in ink like a printed filet chart: the thread
      // itself is usually white and wouldn't show against open mesh.
      ctx.fillStyle = theme.symbolText;
      ctx.fillRect(left, top, cw, ch);
      return;
    }

    if (mode === 'paint-by-number') {
      // Unpainted canvas is white; a region "painted" (marked done) shows its color.
      ctx.fillStyle = done ? hex : theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      return;
    }

    if (mode === 'x-stitch') {
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      ctx.strokeStyle = hex;
      ctx.lineWidth = Math.max(1, cellSize / 8);
      ctx.beginPath();
      ctx.moveTo(left + cw * 0.15, top + ch * 0.15);
      ctx.lineTo(left + cw * 0.85, top + ch * 0.85);
      ctx.moveTo(left + cw * 0.85, top + ch * 0.15);
      ctx.lineTo(left + cw * 0.15, top + ch * 0.85);
      ctx.stroke();
      return;
    }

    if (mode === 'diamond') {
      // A faceted resin "drill" is a small gem rather than a flat square -
      // approximate that with a rotated square (rhombus) on a neutral
      // backing, distinct from block mode's flush-filled cell.
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      const cx = left + cw / 2;
      const cy = top + ch / 2;
      const rx = cw * 0.42;
      const ry = ch * 0.42;
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx, cy + ry);
      ctx.lineTo(cx - rx, cy);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (mode === 'bead') {
      // A fuse bead seen from above: a round tube with a hole through it,
      // sitting on a pale pegboard.
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      const cx = left + cw / 2;
      const cy = top + ch / 2;
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.45, 0, Math.PI * 2);
      ctx.arc(cx, cy, cellSize * 0.18, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
      return;
    }

    // symbol | number
    ctx.fillStyle = theme.paintedCellFill;
    ctx.fillRect(left, top, cw, ch);
    const glyph = glyphForMode(mode, paletteIndex, palette);
    if (glyph) {
      ctx.fillStyle = hex;
      ctx.font = `${Math.max(8, cellSize * 0.6)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, left + cw / 2, top + ch / 2 + 1);
    }
  }

  /** An open filet mesh: a small hollow square in the middle of the cell. */
  private paintOpenMesh(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    left: number,
    top: number,
  ): void {
    const { cw, ch } = cellBox(params);
    const size = Math.min(cw, ch) * 0.4;
    ctx.strokeStyle = params.theme.gridLineBold;
    ctx.lineWidth = Math.max(1, Math.min(cw, ch) / 14);
    ctx.strokeRect(left + (cw - size) / 2, top + (ch - size) / 2, size, size);
  }

  /** Thick outlines between regions and one palette number per region, at its deepest cell. */
  private drawRegions(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    map: RegionMap,
  ): void {
    const { width, height, theme } = params;
    const { cw, ch } = cellBox(params);
    const cellSize = Math.min(cw, ch);
    ctx.strokeStyle = theme.regionLine;
    ctx.lineWidth = Math.max(1.5, cellSize / 10);
    ctx.beginPath();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (map.ids[y * width + x] < 0) continue;
        const left = x * cw;
        const top = y * ch;
        // Each cell owns its right and bottom edges, plus top/left on the grid border or next to an empty cell.
        if (isRegionEdge(map, x, y, x + 1, y))
          this.segment(ctx, left + cw, top, left + cw, top + ch);
        if (isRegionEdge(map, x, y, x, y + 1))
          this.segment(ctx, left, top + ch, left + cw, top + ch);
        if (x === 0 || map.ids[y * width + x - 1] < 0) this.segment(ctx, left, top, left, top + ch);
        if (y === 0 || map.ids[(y - 1) * width + x] < 0)
          this.segment(ctx, left, top, left + cw, top);
      }
    }
    ctx.stroke();

    const fontSize = Math.max(7, cellSize * 0.55);
    ctx.fillStyle = theme.regionText;
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const region of map.regions) {
      const done = params.progress?.[region.labelY]?.[region.labelX] === 1;
      if (done) continue; // a painted region no longer needs its number
      ctx.fillText(
        String(region.paletteIndex + 1),
        region.labelX * cw + cw / 2,
        region.labelY * ch + ch / 2 + 1,
      );
    }
  }

  /**
   * Centre lines across the whole grid, or - when a cell is given - only the
   * parts that cross that cell, so single-cell repaints don't erase them.
   */
  private drawCenterLines(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    cellX?: number,
    cellY?: number,
  ): void {
    const { width, height, theme } = params;
    const { cw, ch } = cellBox(params);
    const cx = (width / 2) * cw;
    const cy = (height / 2) * ch;
    ctx.strokeStyle = theme.centerLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (cellX === undefined || cellY === undefined) {
      this.segment(ctx, cx, 0, cx, height * ch);
      this.segment(ctx, 0, cy, width * cw, cy);
    } else {
      const left = cellX * cw;
      const top = cellY * ch;
      if (cx >= left && cx <= left + cw) this.segment(ctx, cx, top, cx, top + ch);
      if (cy >= top && cy <= top + ch) this.segment(ctx, left, cy, left + cw, cy);
    }
    ctx.stroke();
  }

  private segment(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }

  private drawGridLines(ctx: CanvasRenderingContext2D, params: GridRenderParams): void {
    const { width, height } = params;
    const { cw, ch } = cellBox(params);
    for (let i = 0; i <= width; i++) {
      this.strokeLine(
        ctx,
        params,
        i * cw,
        0,
        i * cw,
        height * ch,
        isBoldGridLine(i, params.boldEvery),
      );
    }
    for (let j = 0; j <= height; j++) {
      this.strokeLine(
        ctx,
        params,
        0,
        j * ch,
        width * cw,
        j * ch,
        isBoldGridLine(j, params.boldEvery),
      );
    }
  }

  private drawCellBorder(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    x: number,
    y: number,
  ): void {
    const { cw, ch } = cellBox(params);
    const left = x * cw;
    const top = y * ch;
    const right = left + cw;
    const bottom = top + ch;

    const every = params.boldEvery;
    this.strokeLine(ctx, params, left, top, right, top, isBoldGridLine(y, every));
    this.strokeLine(ctx, params, left, bottom, right, bottom, isBoldGridLine(y + 1, every));
    this.strokeLine(ctx, params, left, top, left, bottom, isBoldGridLine(x, every));
    this.strokeLine(ctx, params, right, top, right, bottom, isBoldGridLine(x + 1, every));
  }

  private strokeLine(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    bold: boolean,
  ): void {
    ctx.strokeStyle = bold ? params.theme.gridLineBold : params.theme.gridLine;
    ctx.lineWidth = bold ? 1.5 : 0.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  /**
   * Half and quarter stitches: a thick stroke in the thread colour over a
   * slightly wider dark edge, so pale threads still read on any background.
   * Edges are all drawn first so a neighbour's edge never covers a stitch.
   */
  private drawPartials(ctx: CanvasRenderingContext2D, params: LineRenderParams): void {
    const { palette, highlightIndex } = params;
    const { cw, ch } = cellBox(params);
    const cellSize = Math.min(cw, ch);
    const partials = params.partials ?? [];
    if (partials.length === 0) return;
    const width = Math.max(2, cellSize * 0.26);
    for (const pass of ['edge', 'colour'] as const) {
      ctx.lineWidth = pass === 'edge' ? width + Math.max(1, cellSize * 0.06) : width;
      for (const stitch of partials) {
        const entry = palette[stitch.paletteIndex];
        if (!entry) continue;
        const faded =
          highlightIndex !== null &&
          highlightIndex !== undefined &&
          highlightIndex !== stitch.paletteIndex;
        ctx.globalAlpha = faded ? 0.25 : 1;
        ctx.strokeStyle = pass === 'edge' ? 'rgba(40, 34, 28, 0.85)' : entry.color.hex;
        const [x1, y1, x2, y2] = PART_SEGMENT[stitch.part];
        ctx.beginPath();
        ctx.moveTo((stitch.x + x1) * cw, (stitch.y + y1) * ch);
        ctx.lineTo((stitch.x + x2) * cw, (stitch.y + y2) * ch);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Draws backstitch lines (plus any drag preview and snap marker) on the overlay canvas. */
  renderLines(ctx: CanvasRenderingContext2D, params: LineRenderParams): void {
    const { width, height, lines, palette, highlightIndex } = params;
    const { cw, ch } = cellBox(params);
    const cellSize = Math.min(cw, ch);
    ctx.clearRect(0, 0, width * cw, height * ch);
    ctx.lineCap = 'round';
    this.drawPartials(ctx, params);
    ctx.lineWidth = Math.max(2, cellSize * 0.15);

    for (const line of lines) {
      const entry = palette[line.paletteIndex];
      if (!entry) continue;
      const faded =
        highlightIndex !== null &&
        highlightIndex !== undefined &&
        highlightIndex !== line.paletteIndex;
      ctx.globalAlpha = faded ? 0.25 : 1;
      ctx.strokeStyle = entry.color.hex;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(line.x1 * cw, line.y1 * ch);
      ctx.lineTo(line.x2 * cw, line.y2 * ch);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const { preview, marker } = params;
    if (preview && (preview.from.x !== preview.to.x || preview.from.y !== preview.to.y)) {
      ctx.strokeStyle = preview.color;
      ctx.setLineDash([cellSize * 0.3, cellSize * 0.2]);
      ctx.beginPath();
      ctx.moveTo(preview.from.x * cw, preview.from.y * ch);
      ctx.lineTo(preview.to.x * cw, preview.to.y * ch);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    this.drawCellLabels(ctx, params);
    if (marker) {
      ctx.fillStyle = params.markerColor ?? '#d0453a';
      ctx.beginPath();
      ctx.arc(marker.x * cw, marker.y * ch, Math.max(2.5, cellSize * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Cell labels: dark text with a light halo so they read on any colour. */
  private drawCellLabels(ctx: CanvasRenderingContext2D, params: LineRenderParams): void {
    const labels = params.cellLabels ?? [];
    if (labels.length === 0) return;
    const { cw, ch } = cellBox(params);
    const size = Math.max(7, Math.min(cw, ch) * 0.5);
    ctx.font = `bold ${size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, size / 4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillStyle = '#1f1b17';
    for (const label of labels) {
      const cx = (label.x + 0.5) * cw;
      const cy = (label.y + 0.5) * ch + 1;
      ctx.strokeText(label.text, cx, cy);
      ctx.fillText(label.text, cx, cy);
    }
  }
}
