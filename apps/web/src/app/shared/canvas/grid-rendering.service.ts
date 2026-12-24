import { Injectable } from '@angular/core';

import {
  Backstitch,
  CellLattice,
  ConfettiMap,
  DrillShape,
  PART_SEGMENT,
  PaletteEntry,
  PartialStitch,
  RegionMap,
  computeRegions,
  isOffsetLattice,
  isRegionEdge,
  latticeCellBox,
  latticeCellCentre,
  latticeCellShape,
  latticeExtent,
  latticeGuideLines,
  latticeHasCell,
  latticeOutlinePolygon,
} from '@hobbygrid/types';

import {
  colorHexForCell,
  confettiHeatStep,
  glyphForMode,
  GridTheme,
  isBoldGridLine,
  mirrorColumn,
  mirrorPointX,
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
   * Draw the pattern flipped left-right (fuse beads, as ironed). Only where
   * things are drawn changes: cell (x, y) still means the pattern's own cell,
   * symbols and numbers stay readable, and bold board guides stay on the
   * real board edges (which flip along with the piece).
   */
  mirror?: boolean;
  /**
   * One cell's width / height (default 1, square). `cellSize` is the cell's
   * height; a knit stitch, wider than tall, is `cellSize * cellAspect` wide.
   */
  cellAspect?: number;
  /** Staggered bead lattice (peyote/brick, hexagon/round pegboard); a square grid when absent. */
  lattice?: CellLattice;
  /** Tile mode: grout colour and the grout's share of a cell's side. */
  tile?: { groutColor: string; groutFraction: number } | null;
  /** Diamond mode: square drills (the default) or round ones. */
  drillShape?: DrillShape;
}

/** Tile mode without settings: 20 mm tiles with 2 mm mid-grey grout. */
const DEFAULT_TILE_STYLE = { groutColor: '#9b9893', groutFraction: 2 / 22 };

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
  /** Draw flipped left-right, matching the cell canvas's `mirror`. */
  mirror?: boolean;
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

type ColumnParams = { width: number; cellSize: number; cellAspect?: number; mirror?: boolean };

/** Canvas x (in CSS pixels) of a pattern x position measured in cells, honouring `mirror`. */
function screenX(x: number, params: ColumnParams): number {
  return mirrorPointX(x, params.width, params.mirror === true) * cellBox(params).cw;
}

/** Canvas x (in CSS pixels) of the left edge of the column where pattern cell `x` is drawn. */
function columnLeft(x: number, params: ColumnParams): number {
  return mirrorColumn(x, params.width, params.mirror === true) * cellBox(params).cw;
}

/** A rectangle of cells (the confetti area picked from the editor's list). */
export interface CellArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ConfettiRenderParams {
  width: number;
  height: number;
  cellSize: number;
  theme: GridTheme;
  /** The confetti to show, or null to show none. */
  map: ConfettiMap | null;
  /** An area to outline, e.g. the one picked from the worst-areas list. */
  focus?: CellArea | null;
  /** One cell's width / height, as in GridRenderParams (knit stitches are wider than tall). */
  cellAspect?: number;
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
    if (params.lattice && isOffsetLattice(params.lattice)) {
      this.renderLattice(ctx, params, params.lattice);
      return;
    }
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
    if (params.lattice && isOffsetLattice(params.lattice)) {
      this.renderLatticeCell(ctx, params, params.lattice, x, y);
      return;
    }
    const { cw, ch } = cellBox(params);
    ctx.clearRect(columnLeft(x, params), y * ch, cw, ch);
    this.paintCellBody(ctx, params, x, y);
    this.drawCellBorder(ctx, params, x, y);
    if (params.showCenter) this.drawCenterLines(ctx, params, x, y);
  }

  // ---- staggered bead lattices (peyote, brick, hexagon/round pegboards) -------

  /**
   * Every bead on its staggered lattice - a rounded rectangle for seed
   * beads, a round fuse bead on each real peg of a shaped pegboard - then
   * the guides (or the board's outline).
   */
  private renderLattice(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
  ): void {
    const { width, height, cellSize, theme } = params;
    const extent = latticeExtent(lattice, width, height);
    ctx.clearRect(0, 0, extent.width * cellSize, extent.height * cellSize);
    ctx.fillStyle = theme.paintedCellFill;
    ctx.fillRect(0, 0, extent.width * cellSize, extent.height * cellSize);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) this.paintBead(ctx, params, lattice, x, y);
    }
    this.drawLatticeGuides(ctx, params, lattice);
    this.drawBoardOutline(ctx, params, lattice);
    if (params.showCenter) this.drawLatticeCenter(ctx, params, lattice);
  }

  /** Repaints one bead; guides and centre lines are redrawn on top. */
  private renderLatticeCell(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
    x: number,
    y: number,
  ): void {
    const { cellSize, theme } = params;
    const box = latticeCellBox(lattice, x, y);
    ctx.fillStyle = theme.paintedCellFill;
    ctx.fillRect(
      box.left * cellSize,
      box.top * cellSize,
      box.width * cellSize,
      box.height * cellSize,
    );
    this.paintBead(ctx, params, lattice, x, y);
    this.drawLatticeGuides(ctx, params, lattice);
    this.drawBoardOutline(ctx, params, lattice);
    if (params.showCenter) this.drawLatticeCenter(ctx, params, lattice);
  }

  /**
   * The shape a bead is drawn as, inset so neighbours show a gap: a rounded
   * rectangle for seed beads, a circle for a fuse bead on a hexagonal peg.
   */
  private beadPath(
    ctx: CanvasRenderingContext2D,
    cellSize: number,
    lattice: CellLattice,
    x: number,
    y: number,
  ): void {
    if (latticeCellShape(lattice) === 'round') {
      const centre = latticeCellCentre(lattice, x, y);
      ctx.beginPath();
      ctx.arc(centre.x * cellSize, centre.y * cellSize, cellSize * 0.45, 0, Math.PI * 2);
      ctx.closePath();
      return;
    }
    const box = latticeCellBox(lattice, x, y);
    const gap = Math.max(0.5, cellSize * 0.08);
    const left = box.left * cellSize + gap / 2;
    const top = box.top * cellSize + gap / 2;
    const w = box.width * cellSize - gap;
    const h = box.height * cellSize - gap;
    const r = Math.min(w, h) * 0.3;
    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.arcTo(left + w, top, left + w, top + h, r);
    ctx.arcTo(left + w, top + h, left, top + h, r);
    ctx.arcTo(left, top + h, left, top, r);
    ctx.arcTo(left, top, left + w, top, r);
    ctx.closePath();
  }

  private paintBead(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
    x: number,
    y: number,
  ): void {
    const { cellSize, theme, palette, mode } = params;
    // A shaped pegboard has no peg here: leave the board background.
    if (!latticeHasCell(lattice, x, y, params.width, params.height)) return;
    const paletteIndex = params.grid[y][x];
    this.beadPath(ctx, cellSize, lattice, x, y);
    if (paletteIndex < 0 || !palette[paletteIndex]) {
      ctx.fillStyle = theme.emptyCellFill;
      ctx.fill();
      ctx.strokeStyle = theme.gridLine;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      return;
    }
    const hex = colorHexForCell(paletteIndex, palette) ?? theme.emptyCellFill;
    const glyph = glyphForMode(mode, paletteIndex, palette);
    ctx.fillStyle = glyph ? theme.paintedCellFill : hex;
    ctx.fill();
    ctx.strokeStyle = glyph ? hex : 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = glyph ? Math.max(1, cellSize / 12) : 0.75;
    ctx.stroke();
    const box = latticeCellBox(lattice, x, y);
    const cx = (box.left + box.width / 2) * cellSize;
    const cy = (box.top + box.height / 2) * cellSize;
    if (!glyph && mode === 'bead') {
      // the fuse bead's hole
      ctx.fillStyle = theme.paintedCellFill;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    if (glyph) {
      ctx.fillStyle = hex;
      ctx.font = `${Math.max(7, Math.min(box.width, box.height) * cellSize * 0.6)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, cx, cy + 1);
    }
    if (params.progress?.[y]?.[x] === 1) {
      this.beadPath(ctx, cellSize, lattice, x, y);
      ctx.fillStyle = theme.doneOverlay;
      ctx.fill();
    }
    const highlight = params.highlightIndex;
    if (highlight !== null && highlight !== undefined && highlight !== paletteIndex) {
      this.beadPath(ctx, cellSize, lattice, x, y);
      ctx.fillStyle = theme.dimOverlay;
      ctx.fill();
    }
  }

  /** Bold counting guides that follow the bead edges, every `boldEvery` beads. */
  private drawLatticeGuides(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
  ): void {
    const { width, height, cellSize, theme } = params;
    ctx.strokeStyle = theme.gridLineBold;
    ctx.lineWidth = 1.5;
    for (const line of latticeGuideLines(lattice, width, height, params.boldEvery ?? 10)) {
      ctx.beginPath();
      line.forEach((p, i) =>
        i === 0
          ? ctx.moveTo(p.x * cellSize, p.y * cellSize)
          : ctx.lineTo(p.x * cellSize, p.y * cellSize),
      );
      ctx.stroke();
    }
  }

  /** A hexagon or round pegboard's edge, half a peg outside its outer pegs. */
  private drawBoardOutline(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
  ): void {
    const outline = latticeOutlinePolygon(lattice, params.width, params.height);
    if (!outline) return;
    const { cellSize, theme } = params;
    ctx.strokeStyle = theme.gridLineBold;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    outline.forEach((p, i) =>
      i === 0
        ? ctx.moveTo(p.x * cellSize, p.y * cellSize)
        : ctx.lineTo(p.x * cellSize, p.y * cellSize),
    );
    ctx.closePath();
    ctx.stroke();
  }

  private drawLatticeCenter(
    ctx: CanvasRenderingContext2D,
    params: GridRenderParams,
    lattice: CellLattice,
  ): void {
    const { width, height, cellSize, theme } = params;
    const extent = latticeExtent(lattice, width, height);
    ctx.strokeStyle = theme.centerLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    this.segment(
      ctx,
      (extent.width / 2) * cellSize,
      0,
      (extent.width / 2) * cellSize,
      extent.height * cellSize,
    );
    this.segment(
      ctx,
      0,
      (extent.height / 2) * cellSize,
      extent.width * cellSize,
      (extent.height / 2) * cellSize,
    );
    ctx.stroke();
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
    const left = columnLeft(x, params);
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
      // A resin drill from above on the sticky canvas: square drills sit
      // almost edge to edge, round ones leave canvas showing between them.
      // A light facet across the top-left reads as the gem's cut face.
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      ctx.fillStyle = hex;
      ctx.beginPath();
      if (params.drillShape === 'round') {
        ctx.ellipse(left + cw / 2, top + ch / 2, cw * 0.44, ch * 0.44, 0, 0, Math.PI * 2);
      } else {
        const inset = Math.max(0.5, cw * 0.04);
        ctx.rect(left + inset, top + inset, cw - 2 * inset, ch - 2 * inset);
      }
      ctx.fill();
      if (cellSize >= 8) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.beginPath();
        ctx.moveTo(left + cw * 0.22, top + ch * 0.22);
        ctx.lineTo(left + cw * 0.5, top + ch * 0.22);
        ctx.lineTo(left + cw * 0.22, top + ch * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    if (mode === 'tile') {
      // A square tile seen from above, with half the grout gap on each side
      // so neighbouring tiles show one full gap between them.
      const tile = params.tile ?? DEFAULT_TILE_STYLE;
      ctx.fillStyle = tile.groutColor;
      ctx.fillRect(left, top, cellSize, cellSize);
      const inset = (cellSize * tile.groutFraction) / 2;
      ctx.fillStyle = hex;
      ctx.fillRect(left + inset, top + inset, cellSize - 2 * inset, cellSize - 2 * inset);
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

    if (mode === 'fused') {
      // Half-fused beads from above: each melts into a rounded square that
      // meets its neighbours, leaving a small pinched gap where four beads
      // meet and a nearly closed hole showing the board.
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cw, ch);
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.roundRect(left, top, cw, ch, cellSize * 0.28);
      ctx.fill();
      ctx.fillStyle = theme.paintedCellFill;
      ctx.beginPath();
      ctx.arc(left + cw / 2, top + ch / 2, cellSize * 0.07, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (mode === 'pile') {
      // Latch-hook pile from above: each knot a soft rounded tuft that
      // nearly touches its neighbours, over the pale rug canvas.
      ctx.fillStyle = theme.paintedCellFill;
      ctx.fillRect(left, top, cellSize, cellSize);
      const inset = cellSize * 0.04;
      const side = cellSize - 2 * inset;
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.roundRect(left + inset, top + inset, side, side, side * 0.4);
      ctx.fill();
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
        // The pattern cell's own left and right edges, wherever mirroring puts them on screen.
        const left = screenX(x, params);
        const right = screenX(x + 1, params);
        const top = y * ch;
        // Each cell owns its right and bottom edges, plus top/left on the grid border or next to an empty cell.
        if (isRegionEdge(map, x, y, x + 1, y)) this.segment(ctx, right, top, right, top + ch);
        if (isRegionEdge(map, x, y, x, y + 1)) this.segment(ctx, left, top + ch, right, top + ch);
        if (x === 0 || map.ids[y * width + x - 1] < 0) this.segment(ctx, left, top, left, top + ch);
        if (y === 0 || map.ids[(y - 1) * width + x] < 0) this.segment(ctx, left, top, right, top);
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
        columnLeft(region.labelX, params) + cw / 2,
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
      const left = columnLeft(cellX, params);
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
      // Line i of the pattern; bold-ness is counted from the pattern's own left
      // edge so mirrored board guides still mark real pegboard edges.
      const x = screenX(i, params);
      this.strokeLine(ctx, params, x, 0, x, height * ch, isBoldGridLine(i, params.boldEvery));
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
    const { ch } = cellBox(params);
    // The pattern cell's own left (line x) and right (line x + 1) edges; when
    // mirrored, its left edge is drawn on the right.
    const left = screenX(x, params);
    const right = screenX(x + 1, params);
    const top = y * ch;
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
    // Tiles show their own grout lines; only the sheet edges are drawn over them.
    if (!bold && params.mode === 'tile') return;
    // A fused piece is one melted sheet: no grid over it.
    if (params.mode === 'fused') return;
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
        ctx.moveTo(screenX(stitch.x + x1, params), (stitch.y + y1) * ch);
        ctx.lineTo(screenX(stitch.x + x2, params), (stitch.y + y2) * ch);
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
      ctx.moveTo(screenX(line.x1, params), line.y1 * ch);
      ctx.lineTo(screenX(line.x2, params), line.y2 * ch);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const { preview, marker } = params;
    if (preview && (preview.from.x !== preview.to.x || preview.from.y !== preview.to.y)) {
      ctx.strokeStyle = preview.color;
      ctx.setLineDash([cellSize * 0.3, cellSize * 0.2]);
      ctx.beginPath();
      ctx.moveTo(screenX(preview.from.x, params), preview.from.y * ch);
      ctx.lineTo(screenX(preview.to.x, params), preview.to.y * ch);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    this.drawCellLabels(ctx, params);
    if (marker) {
      ctx.fillStyle = params.markerColor ?? '#d0453a';
      ctx.beginPath();
      ctx.arc(
        screenX(marker.x, params),
        marker.y * ch,
        Math.max(2.5, cellSize * 0.14),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  /**
   * The confetti heat map, on its own canvas above the cells: each block
   * tinted by its share of lone stitches (a sequential, semi-transparent
   * scale from the theme), every lone stitch marked with a ringed dot, and
   * the focused area outlined.
   */
  renderConfetti(ctx: CanvasRenderingContext2D, params: ConfettiRenderParams): void {
    const { width, height, theme, map, focus } = params;
    const { cw, ch } = cellBox(params);
    const cellSize = Math.min(cw, ch);
    ctx.clearRect(0, 0, width * cw, height * ch);

    if (map && map.width === width && map.height === height) {
      const steps = theme.confettiHeat;
      for (const block of map.blocks) {
        const step = confettiHeatStep(block.density);
        if (step < 0) continue;
        ctx.fillStyle = steps[Math.min(step, steps.length - 1)];
        ctx.fillRect(block.x * cw, block.y * ch, block.width * cw, block.height * ch);
      }

      if (map.count > 0) {
        // One path for every dot, so thousands of them cost one fill and one stroke.
        const radius = Math.max(1.5, cellSize * 0.22);
        ctx.beginPath();
        for (let i = 0; i < map.lone.length; i++) {
          if (map.lone[i] === 0) continue;
          const cx = (i % width) * cw + cw / 2;
          const cy = Math.floor(i / width) * ch + ch / 2;
          ctx.moveTo(cx + radius, cy);
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        }
        ctx.fillStyle = theme.confettiMarkFill;
        ctx.fill();
        ctx.strokeStyle = theme.confettiMark;
        ctx.lineWidth = Math.max(1, cellSize * 0.08);
        ctx.stroke();
      }
    }

    if (focus) {
      const inset = 1;
      ctx.strokeStyle = theme.confettiFocus;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(
        focus.x * cw + inset,
        focus.y * ch + inset,
        focus.width * cw - inset * 2,
        focus.height * ch - inset * 2,
      );
      ctx.setLineDash([]);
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
