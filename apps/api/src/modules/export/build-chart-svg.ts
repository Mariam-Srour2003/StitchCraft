import { contrastTextColor, craftLattice } from '@hobbygrid/color';
import type { CellLattice, Pattern } from '@hobbygrid/types';
import {
  decodeGrid,
  isOffsetLattice,
  latticeCellBox,
  latticeCellCentre,
  latticeCellShape,
  latticeExtent,
  latticeGuideLines,
  latticeHasCell,
  latticeOutlinePolygon,
  PART_SEGMENT,
} from '@hobbygrid/types';

const EMPTY_CELL_FILL = '#f4f1ec';
const GRID_LINE = '#d8d2c8';
const GRID_LINE_BOLD = '#a39a8c';
const BOLD_EVERY = 10;

export interface BuildChartSvgOptions {
  /** Pixels per stitch/drill cell. */
  cellSize?: number;
}

/**
 * Builds a standalone SVG chart: colored cells + symbol glyphs + grid guides
 * (bold every 10, matching the editor), same visual language as
 * `GridRenderingService`'s symbol mode but as a static, printable/embeddable
 * document. Pure string building - no canvas/DOM - so it's usable both to
 * serve `.svg` directly and as the source `sharp` rasterizes into `.png`.
 */
export function buildChartSvg(pattern: Pattern, options: BuildChartSvgOptions = {}): string {
  const cellSize = options.cellSize ?? 24;
  const decoded = decodeGrid(pattern.grid, pattern.width);
  const lattice = craftLattice(pattern.type, pattern.meta);
  if (isOffsetLattice(lattice)) return beadChartSvg(pattern, decoded, lattice, cellSize);
  const width = pattern.width * cellSize;
  const height = pattern.height * cellSize;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${EMPTY_CELL_FILL}" />`,
  ];

  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      const paletteIndex = decoded[y][x];
      if (paletteIndex < 0) continue;
      const entry = pattern.palette[paletteIndex];
      if (!entry) continue;

      const left = x * cellSize;
      const top = y * cellSize;
      parts.push(
        `<rect x="${left}" y="${top}" width="${cellSize}" height="${cellSize}" fill="${entry.color.hex}" />`,
      );

      const textColor = contrastTextColor(entry.color.rgb);
      const cx = left + cellSize / 2;
      const cy = top + cellSize / 2;
      parts.push(
        `<text x="${cx}" y="${cy}" fill="${textColor}" font-size="${cellSize * 0.55}" text-anchor="middle" dominant-baseline="central">${escapeXml(entry.symbol)}</text>`,
      );
    }
  }

  for (let i = 0; i <= pattern.width; i++) {
    parts.push(gridLine(i * cellSize, 0, i * cellSize, height, i % BOLD_EVERY === 0));
  }
  for (let j = 0; j <= pattern.height; j++) {
    parts.push(gridLine(0, j * cellSize, width, j * cellSize, j % BOLD_EVERY === 0));
  }

  // Half and quarter stitches: a thick stroke in the thread colour, edged in
  // a darker line so pale threads still show against the chart.
  const partWidth = Math.max(2, cellSize * 0.24);
  for (const stitch of pattern.meta.partialStitches ?? []) {
    const entry = pattern.palette[stitch.paletteIndex];
    if (!entry) continue;
    const [fx1, fy1, fx2, fy2] = PART_SEGMENT[stitch.part];
    const coords = `x1="${(stitch.x + fx1) * cellSize}" y1="${(stitch.y + fy1) * cellSize}" x2="${(stitch.x + fx2) * cellSize}" y2="${(stitch.y + fy2) * cellSize}"`;
    parts.push(
      `<line ${coords} stroke="#3a3530" stroke-width="${partWidth + 1.5}" stroke-linecap="round" />`,
      `<line ${coords} stroke="${entry.color.hex}" stroke-width="${partWidth}" stroke-linecap="round" />`,
    );
  }

  // Backstitch goes on top of everything, like on the fabric.
  const lineWidth = Math.max(1.5, cellSize * 0.12);
  for (const line of pattern.meta.backstitches ?? []) {
    const entry = pattern.palette[line.paletteIndex];
    if (!entry) continue;
    parts.push(
      `<line x1="${line.x1 * cellSize}" y1="${line.y1 * cellSize}" x2="${line.x2 * cellSize}" y2="${line.y2 * cellSize}" stroke="${entry.color.hex}" stroke-width="${lineWidth}" stroke-linecap="round" />`,
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

/**
 * Bead chart on a staggered lattice. Seed beads: each bead a rounded
 * rectangle (peyote columns or brick rows half a bead apart), with bold
 * guides every 10 beads that follow the bead edges. Hexagon and round
 * pegboards: a round bead on every peg that exists, and the board's outline.
 */
function beadChartSvg(
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  cellSize: number,
): string {
  const extent = latticeExtent(lattice, pattern.width, pattern.height);
  const width = round(extent.width * cellSize);
  const height = round(extent.height * cellSize);
  const gap = Math.max(0.75, cellSize * 0.06);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" />`,
  ];
  const roundBeads = latticeCellShape(lattice) === 'round';
  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      if (roundBeads) {
        parts.push(pegSvg(pattern, decoded, lattice, x, y, cellSize));
        continue;
      }
      const box = latticeCellBox(lattice, x, y);
      const left = box.left * cellSize + gap / 2;
      const top = box.top * cellSize + gap / 2;
      const w = box.width * cellSize - gap;
      const h = box.height * cellSize - gap;
      const radius = Math.min(w, h) * 0.3;
      const entry = pattern.palette[decoded[y][x]];
      const shape = `x="${round(left)}" y="${round(top)}" width="${round(w)}" height="${round(h)}" rx="${round(radius)}"`;
      if (!entry) {
        parts.push(`<rect ${shape} fill="${EMPTY_CELL_FILL}" />`);
        continue;
      }
      parts.push(
        `<rect ${shape} fill="${entry.color.hex}" stroke="#00000033" stroke-width="0.5" />`,
      );
      parts.push(
        `<text x="${round(left + w / 2)}" y="${round(top + h / 2)}" fill="${contrastTextColor(entry.color.rgb)}" font-size="${round(Math.min(w, h) * 0.55)}" text-anchor="middle" dominant-baseline="central">${escapeXml(entry.symbol)}</text>`,
      );
    }
  }
  for (const line of latticeGuideLines(lattice, pattern.width, pattern.height, BOLD_EVERY)) {
    const points = line.map((p) => `${round(p.x * cellSize)},${round(p.y * cellSize)}`).join(' ');
    parts.push(
      `<polyline points="${points}" fill="none" stroke="${GRID_LINE_BOLD}" stroke-width="1.5" />`,
    );
  }
  const outline = latticeOutlinePolygon(lattice, pattern.width, pattern.height);
  if (outline) {
    const points = outline
      .map((p) => `${round(p.x * cellSize)},${round(p.y * cellSize)}`)
      .join(' ');
    parts.push(
      `<polygon points="${points}" fill="none" stroke="${GRID_LINE_BOLD}" stroke-width="1.5" />`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

/** One peg of a hexagon or round board: nothing off the board, a round bead with its symbol on it. */
function pegSvg(
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  x: number,
  y: number,
  cellSize: number,
): string {
  if (!latticeHasCell(lattice, x, y, pattern.width, pattern.height)) return '';
  const centre = latticeCellCentre(lattice, x, y);
  const cx = round(centre.x * cellSize);
  const cy = round(centre.y * cellSize);
  const r = round(cellSize * 0.45);
  const entry = pattern.palette[decoded[y][x]];
  if (!entry) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${EMPTY_CELL_FILL}" />`;
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${entry.color.hex}" stroke="#00000033" stroke-width="0.5" />` +
    `<text x="${cx}" y="${cy}" fill="${contrastTextColor(entry.color.rgb)}" font-size="${round(cellSize * 0.5)}" text-anchor="middle" dominant-baseline="central">${escapeXml(entry.symbol)}</text>`
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

function gridLine(x1: number, y1: number, x2: number, y2: number, bold: boolean): string {
  const stroke = bold ? GRID_LINE_BOLD : GRID_LINE;
  const width = bold ? 1.5 : 0.5;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}" />`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
