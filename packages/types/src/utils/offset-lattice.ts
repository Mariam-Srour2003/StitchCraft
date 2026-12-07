import type { Rgb } from '../models/color.model';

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

export interface CellLattice {
  offset: LatticeOffset;
  /** One cell's height divided by its width, as charted (1 = square). */
  cellAspect: number;
}

export const SQUARE_LATTICE: CellLattice = { offset: 'none', cellAspect: 1 };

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

/**
 * Hit-testing: the cell under a point given in cell widths, or null when
 * the point is outside every cell (off the grid, or in the half-cell notch
 * the stagger leaves at an edge).
 */
export function latticeCellAt(
  lattice: CellLattice,
  px: number,
  py: number,
  width: number,
  height: number,
): { x: number; y: number } | null {
  if (px < 0 || py < 0) return null;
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
 * lattice this is simply width / photoAspect.
 */
export function latticeHeightFor(lattice: CellLattice, width: number, photoAspect: number): number {
  const a = lattice.cellAspect;
  if (lattice.offset === 'columns') return width / (photoAspect * a) - 0.5;
  if (lattice.offset === 'rows') return (width + 0.5) / (photoAspect * a);
  return width / (photoAspect * a);
}

/** Columns for a pattern `height` cells tall with the photo's shape; the inverse of latticeHeightFor. */
export function latticeWidthFor(lattice: CellLattice, height: number, photoAspect: number): number {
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
