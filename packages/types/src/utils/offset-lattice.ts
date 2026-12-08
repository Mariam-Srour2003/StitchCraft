import type { Rgb } from '../models/color.model';
import type { EncodedRow } from '../models/grid';
import { countCellsByIndex } from '../models/grid';
import type { BoardShape } from '../models/pattern.model';

/**
 * Where cells sit relative to each other. On a square grid (`none`) every
 * cell lines up with its neighbours. Seed-bead weaving staggers them:
 * - `columns` (peyote): every odd column sits half a cell lower;
 * - `rows` (brick): every odd row sits half a cell further right.
 *
 * The grid itself is stored exactly as for any other craft - `width` cells
 * across, `height` cells down - only the drawing, hit-testing and photo
 * sampling know about the offset.
 */
export type LatticeOffset = 'none' | 'columns' | 'rows';

/** The outline of a shaped pegboard: only pegs inside it exist. */
export type LatticeOutline = Exclude<BoardShape, 'square'>;

export interface CellLattice {
  offset: LatticeOffset;
  /** One cell's height divided by its width, as charted (1 = square). */
  cellAspect: number;
  /**
   * Shaped pegboards (fuse beads): the cells are round pegs packed
   * hexagonally (`rows` offset, rows sqrt(3)/2 apart) and only the pegs
   * inside this outline exist; cells outside it stay empty. Absent: every
   * cell of the width x height grid exists.
   */
  outline?: LatticeOutline;
}

export const SQUARE_LATTICE: CellLattice = { offset: 'none', cellAspect: 1 };

/** Distance between rows of a hexagonal peg lattice, in peg pitches: sqrt(3)/2. */
export const HEX_ROW_PITCH = Math.sqrt(3) / 2;

/** The lattice of a hexagon or round pegboard: round pegs, hexagonally packed. */
export function pegboardLattice(outline: LatticeOutline): CellLattice {
  return { offset: 'rows', cellAspect: HEX_ROW_PITCH, outline };
}

/** Whether only some cells exist (a hexagon or round pegboard). */
export function hasLatticeOutline(
  lattice: CellLattice,
): lattice is CellLattice & { outline: LatticeOutline } {
  return lattice.outline !== undefined;
}

/** How a cell is drawn: a round bead on a peg, or a rounded rectangle (seed beads, squares). */
export function latticeCellShape(lattice: CellLattice): 'round' | 'box' {
  return hasLatticeOutline(lattice) ? 'round' : 'box';
}

/** A cell's rectangle, measured in cell widths from the lattice's top-left corner. */
export interface LatticeBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Whether cells are staggered (peyote or brick) rather than on a square grid. */
export function isOffsetLattice(lattice: CellLattice): boolean {
  return lattice.offset !== 'none';
}

/** How far (in cells, 0 or 0.5) this cell is pushed down (columns) or right (rows). */
export function cellShift(lattice: CellLattice, x: number, y: number): number {
  if (lattice.offset === 'columns') return x % 2 === 1 ? 0.5 : 0;
  if (lattice.offset === 'rows') return y % 2 === 1 ? 0.5 : 0;
  return 0;
}

/** The rectangle cell (x, y) occupies, in cell widths. */
export function latticeCellBox(lattice: CellLattice, x: number, y: number): LatticeBox {
  const a = lattice.cellAspect;
  const shift = cellShift(lattice, x, y);
  if (lattice.offset === 'rows') return { left: x + shift, top: y * a, width: 1, height: a };
  return { left: x, top: (y + shift) * a, width: 1, height: a };
}

/**
 * The whole lattice's size in cell widths: the half-cell stagger adds half
 * a cell along the offset direction (when there is a second column/row to
 * be offset at all).
 */
export function latticeExtent(
  lattice: CellLattice,
  width: number,
  height: number,
): { width: number; height: number } {
  const a = lattice.cellAspect;
  if (lattice.offset === 'columns') {
    return { width, height: (height + (width > 1 ? 0.5 : 0)) * a };
  }
  if (lattice.offset === 'rows') {
    return { width: width + (height > 1 ? 0.5 : 0), height: height * a };
  }
  return { width, height: height * a };
}

/** The centre of cell (x, y), in cell widths. */
export function latticeCellCentre(
  lattice: CellLattice,
  x: number,
  y: number,
): { x: number; y: number } {
  const box = latticeCellBox(lattice, x, y);
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Hit-testing: the cell under a point given in cell widths, or null when
 * the point is outside every cell (off the grid, or in the half-cell notch
 * the stagger leaves at an edge). On a shaped pegboard the nearest peg wins
 * (each peg owns the hexagon around it), and points nearer a missing peg -
 * outside the board's outline - hit nothing.
 */
export function latticeCellAt(
  lattice: CellLattice,
  px: number,
  py: number,
  width: number,
  height: number,
): { x: number; y: number } | null {
  if (px < 0 || py < 0) return null;
  if (hasLatticeOutline(lattice)) return nearestPeg(lattice, px, py, width, height);
  const a = lattice.cellAspect;
  let x: number;
  let y: number;
  if (lattice.offset === 'rows') {
    y = Math.floor(py / a);
    x = Math.floor(px - cellShift(lattice, 0, y));
  } else {
    x = Math.floor(px);
    y = Math.floor(py / a - cellShift(lattice, x, 0));
  }
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  return { x, y };
}

/**
 * The raster a photo is resized to before sampling the lattice. Each bead
 * covers two raster pixels along the offset direction, so a half-bead shift
 * is exactly one raster pixel: `columns` needs 2 x height + 1 rows, `rows`
 * needs 2 x width + 1 columns. Raster pixels are as wide/tall as the cells,
 * so with the grid sized to the photo's shape the photo isn't stretched.
 */
export function latticeSampleSize(
  lattice: CellLattice,
  width: number,
  height: number,
): { width: number; height: number } {
  if (lattice.offset === 'columns') return { width, height: 2 * height + (width > 1 ? 1 : 0) };
  if (lattice.offset === 'rows') return { width: 2 * width + (height > 1 ? 1 : 0), height };
  return { width, height };
}

/**
 * One colour per cell, from a raster of `latticeSampleSize`: each bead
 * takes the colour at its own centre, i.e. the mean of the two raster
 * pixels it straddles (bilinear sampling at the centre). A square lattice
 * passes the raster through unchanged.
 */
export function sampleLattice(
  raster: readonly Rgb[],
  lattice: CellLattice,
  width: number,
  height: number,
): Rgb[] {
  const size = latticeSampleSize(lattice, width, height);
  if (raster.length !== size.width * size.height) {
    throw new Error(
      `sampleLattice: expected ${size.width * size.height} pixels, got ${raster.length}`,
    );
  }
  if (lattice.offset === 'none') return raster.slice();
  const cells: Rgb[] = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shift = cellShift(lattice, x, y) * 2; // 0 or 1 raster pixel
      let first: Rgb;
      let second: Rgb;
      if (lattice.offset === 'columns') {
        first = raster[(2 * y + shift) * size.width + x];
        second = raster[(2 * y + shift + 1) * size.width + x];
      } else {
        first = raster[y * size.width + 2 * x + shift];
        second = raster[y * size.width + 2 * x + shift + 1];
      }
      cells[y * width + x] = {
        r: Math.round((first.r + second.r) / 2),
        g: Math.round((first.g + second.g) / 2),
        b: Math.round((first.b + second.b) / 2),
      };
    }
  }
  return cells;
}

/**
 * Rows for a pattern `width` cells wide so the lattice has the photo's
 * shape (`photoAspect` = photo width / height). Unrounded; on a square
 * lattice this is simply width / photoAspect. A shaped pegboard's rows
 * depend on its size alone (the photo is cropped to the board instead).
 */
export function latticeHeightFor(lattice: CellLattice, width: number, photoAspect: number): number {
  // A shaped board's rows follow from its size; the photo is cropped to it.
  if (hasLatticeOutline(lattice)) return pegboardSize(lattice.outline, width).height;
  const a = lattice.cellAspect;
  if (lattice.offset === 'columns') return width / (photoAspect * a) - 0.5;
  if (lattice.offset === 'rows') return (width + 0.5) / (photoAspect * a);
  return width / (photoAspect * a);
}

/** Columns for a pattern `height` cells tall with the photo's shape; the inverse of latticeHeightFor. */
export function latticeWidthFor(lattice: CellLattice, height: number, photoAspect: number): number {
  if (hasLatticeOutline(lattice)) {
    // The smallest board with at least this many rows.
    let across = 3;
    while (across < height * 2 && pegboardSize(lattice.outline, across).height < height) across++;
    return pegboardSize(lattice.outline, across).width;
  }
  const a = lattice.cellAspect;
  if (lattice.offset === 'columns') return photoAspect * a * (height + 0.5);
  if (lattice.offset === 'rows') return photoAspect * a * height - 0.5;
  return photoAspect * a * height;
}

/** A guide line as a polyline, in cell widths. */
export type LatticePolyline = ReadonlyArray<{ x: number; y: number }>;

/**
 * Bold counting guides every `every` cells on a staggered lattice. Lines
 * between columns (peyote) or rows (brick) are straight; lines across the
 * stagger step along the beads' edges, so each guide follows one row (or
 * column) of beads instead of cutting through them.
 */
export function latticeGuideLines(
  lattice: CellLattice,
  width: number,
  height: number,
  every: number,
): LatticePolyline[] {
  // A shaped pegboard is a single board: its outline is the only guide.
  if (hasLatticeOutline(lattice)) return [];
  const a = lattice.cellAspect;
  const extent = latticeExtent(lattice, width, height);
  const step = Math.max(1, Math.floor(every));
  const lines: LatticePolyline[] = [];
  const straightAcross = lattice.offset === 'rows';
  // Straight lines: between columns for columns/none, between rows for rows.
  if (straightAcross) {
    for (let j = 0; j <= height; j += step) {
      lines.push([
        { x: 0, y: j * a },
        { x: extent.width, y: j * a },
      ]);
    }
  } else {
    for (let i = 0; i <= width; i += step) {
      lines.push([
        { x: i, y: 0 },
        { x: i, y: extent.height },
      ]);
    }
  }
  // Lines across the stagger.
  if (straightAcross) {
    for (let i = 0; i <= width; i += step) {
      const points: { x: number; y: number }[] = [];
      for (let y = 0; y < height; y++) {
        const x = i + cellShift(lattice, 0, y);
        points.push({ x, y: y * a }, { x, y: (y + 1) * a });
      }
      lines.push(points);
    }
  } else {
    for (let j = 0; j <= height; j += step) {
      const points: { x: number; y: number }[] = [];
      for (let x = 0; x < width; x++) {
        const y = (j + cellShift(lattice, x, 0)) * a;
        points.push({ x, y }, { x: x + 1, y });
      }
      lines.push(points);
    }
  }
  return lines;
}

// ---- shared lattice structure: which cells exist, neighbours, mirror ---------

const EPSILON = 1e-6;

/**
 * Where a shaped board's centre sits, in cell widths: on the middle row
 * (rows are kept odd so the board is symmetric top to bottom), half way
 * across it. With an odd number of pegs across that is the middle peg.
 */
function boardCentre(
  lattice: CellLattice,
  width: number,
  height: number,
): { x: number; y: number; mid: number } {
  const mid = Math.floor(height / 2);
  return {
    x: width / 2 + cellShift(lattice, 0, mid),
    y: (mid + 0.5) * lattice.cellAspect,
    mid,
  };
}

/**
 * Whether a peg at (dx, dy) from the board's centre (in peg pitches) lies
 * on a board whose widest row has `radius` pegs either side of the centre:
 * - hexagon: flat top and bottom, points left and right, `radius + 1` pegs
 *   along each side;
 * - round: within `radius` of the centre.
 */
function insideOutline(outline: LatticeOutline, radius: number, dx: number, dy: number): boolean {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (outline === 'round') return dx * dx + dy * dy <= radius * radius + EPSILON;
  return ay <= radius * HEX_ROW_PITCH + EPSILON && ax + ay / Math.sqrt(3) <= radius + EPSILON;
}

/** Whether cell (x, y) is a real cell - always, except outside a shaped board's outline. */
export function latticeHasCell(
  lattice: CellLattice,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  if (!hasLatticeOutline(lattice)) return true;
  const centre = boardCentre(lattice, width, height);
  const cell = latticeCellCentre(lattice, x, y);
  return insideOutline(lattice.outline, (width - 1) / 2, cell.x - centre.x, cell.y - centre.y);
}

/**
 * Which cells exist, row-major (1 = a real cell), or null when they all do.
 * Conversion leaves the others empty; editing never paints them.
 */
export function latticeMask(
  lattice: CellLattice,
  width: number,
  height: number,
): Uint8Array | null {
  if (!hasLatticeOutline(lattice)) return null;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      mask[y * width + x] = latticeHasCell(lattice, x, y, width, height) ? 1 : 0;
    }
  }
  return mask;
}

/** How many real cells (pegs) the lattice has. */
export function latticeCellCount(lattice: CellLattice, width: number, height: number): number {
  const mask = latticeMask(lattice, width, height);
  return mask ? mask.reduce((sum, v) => sum + v, 0) : width * height;
}

/**
 * The cells touching (x, y): the 8 around it on a square grid; the 6 a
 * staggered bead touches on a peyote, brick or pegboard lattice (two along
 * its own line, two each in the lines either side, half a cell along).
 * Cells off the grid or off a shaped board are left out.
 */
export function latticeNeighbours(
  lattice: CellLattice,
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const add = (nx: number, ny: number) => {
    if (latticeHasCell(lattice, nx, ny, width, height)) out.push({ x: nx, y: ny });
  };
  if (lattice.offset === 'none') {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (dx !== 0 || dy !== 0) add(x + dx, y + dy);
    }
    return out;
  }
  if (lattice.offset === 'rows') {
    add(x - 1, y);
    add(x + 1, y);
    for (const ny of [y - 1, y + 1]) {
      // Cells half a cell left and right of this one's centre.
      const base = x + cellShift(lattice, x, y) - cellShift(lattice, x, ny);
      add(Math.floor(base - 0.5 + EPSILON), ny);
      add(Math.floor(base + 0.5 + EPSILON), ny);
    }
    return out;
  }
  add(x, y - 1);
  add(x, y + 1);
  for (const nx of [x - 1, x + 1]) {
    const base = y + cellShift(lattice, x, y) - cellShift(lattice, nx, y);
    add(nx, Math.floor(base - 0.5 + EPSILON));
    add(nx, Math.floor(base + 0.5 + EPSILON));
  }
  return out;
}

/**
 * The column of the mirror image of cell (x, y) across the board's
 * vertical centre line. On a square grid (and on peyote/brick, which have
 * no exact mirror) that is `width - 1 - x`; on a shaped pegboard the
 * stagger is taken into account so a peg mirrors onto a peg.
 */
export function latticeMirrorColumn(
  lattice: CellLattice,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  if (!hasLatticeOutline(lattice)) return width - 1 - x;
  const centre = boardCentre(lattice, width, height);
  // centre of (x, y) is x + shift(y) + 0.5; its image is 2 * centre.x minus that
  return Math.round(2 * centre.x - x - 2 * cellShift(lattice, x, y) - 1);
}

/** Size of a shaped pegboard design `pegsAcross` pegs across its widest row. */
export function pegboardSize(
  outline: LatticeOutline,
  pegsAcross: number,
): { width: number; height: number } {
  const across = Math.max(3, Math.round(pegsAcross));
  if (outline === 'hexagon') {
    // A regular hexagon has an odd number of pegs across and as many rows.
    const width = across % 2 === 1 ? across : across + 1;
    return { width, height: width };
  }
  // Enough rows (odd, centred) that the circle drawn round the pegs fits
  // inside the chart: the board edge is half a peg beyond the outer pegs.
  const radius = (across - 1) / 2;
  const mid = Math.max(0, Math.ceil((radius + 0.5) / HEX_ROW_PITCH - 0.5 - EPSILON));
  return { width: across, height: 2 * mid + 1 };
}

/**
 * The outline of a shaped pegboard as a closed polygon (in cell widths),
 * half a peg outside the outer pegs; null for unshaped lattices.
 */
export function latticeOutlinePolygon(
  lattice: CellLattice,
  width: number,
  height: number,
): LatticePolyline | null {
  if (!hasLatticeOutline(lattice)) return null;
  const centre = boardCentre(lattice, width, height);
  const radius = (width - 1) / 2 + 0.5;
  const corners = lattice.outline === 'hexagon' ? 6 : 96;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i <= corners; i++) {
    const angle = (2 * Math.PI * i) / corners;
    points.push({ x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) });
  }
  return points;
}

/** The peg nearest a point (in cell widths), or null when that peg isn't on the board. */
function nearestPeg(
  lattice: CellLattice,
  px: number,
  py: number,
  width: number,
  height: number,
): { x: number; y: number } | null {
  const row = Math.floor(py / lattice.cellAspect);
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (let y = row - 1; y <= row + 1; y++) {
    if (y < 0 || y >= height) continue;
    const x = Math.round(px - cellShift(lattice, 0, y) - 0.5);
    if (x < 0 || x >= width) continue;
    const centre = latticeCellCentre(lattice, x, y);
    const distance = (centre.x - px) ** 2 + (centre.y - py) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x, y };
    }
  }
  if (!best || !latticeHasCell(lattice, best.x, best.y, width, height)) return null;
  // Beyond a peg's own hexagon (radius 1/sqrt(3)) is off the board.
  return bestDistance <= 1 / 3 + EPSILON ? best : null;
}

/**
 * Cells per palette index, counting only cells that exist on the lattice:
 * on a hexagon or round pegboard, beads stored outside the board (left over
 * from an older or hand-made grid) have no peg and are never bought.
 */
export function countLatticeCellsByIndex(
  grid: readonly EncodedRow[],
  width: number,
  height: number,
  paletteLength: number,
  lattice: CellLattice,
): number[] {
  const mask = latticeMask(lattice, width, height);
  if (!mask) return countCellsByIndex(grid, paletteLength);
  const counts = new Array<number>(paletteLength).fill(0);
  grid.forEach((row, y) => {
    let x = 0;
    for (const [index, length] of row) {
      for (let i = 0; i < length; i++, x++) {
        if (index === null || index < 0 || index >= paletteLength) continue;
        if (x < width && y < height && mask[y * width + x]) counts[index]++;
      }
    }
  });
  return counts;
}
