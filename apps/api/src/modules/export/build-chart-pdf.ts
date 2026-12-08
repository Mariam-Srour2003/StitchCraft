import PDFDocument from 'pdfkit';

import {
  contrastTextColor,
  craftBoard,
  craftLattice,
  craftStitch,
  DEFAULT_BEAD_CATALOGUE_ID,
  estimateMaterial,
  findBeadCatalogue,
} from '@hobbygrid/color';
import type { CellLattice, Pattern } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  beadLetter,
  decodeGrid,
  catalogueLabel,
  formatWordChartRow,
  hasLatticeOutline,
  isOffsetLattice,
  latticeCellBox,
  latticeCellCentre,
  latticeCellCount,
  latticeExtent,
  latticeGuideLines,
  latticeHasCell,
  latticeOutlinePolygon,
  PART_SEGMENT,
  partialCountByIndex,
  wordChart,
} from '@hobbygrid/types';

import { countPaletteUsage } from './count-palette-usage';

const PAGE_WIDTH = 612; // US Letter, points
const PAGE_HEIGHT = 792;
const PAGE_MARGIN = 36;
const RULER_SIZE = 18;
const TITLE_HEIGHT = 24;
const CELL_PT = 14;
const CELLS_PER_TILE_X = Math.floor((PAGE_WIDTH - 2 * PAGE_MARGIN - RULER_SIZE) / CELL_PT);
const CELLS_PER_TILE_Y = Math.floor(
  (PAGE_HEIGHT - 2 * PAGE_MARGIN - RULER_SIZE - TITLE_HEIGHT) / CELL_PT,
);
const CHART_WIDTH_PT = PAGE_WIDTH - 2 * PAGE_MARGIN - RULER_SIZE;
const CHART_HEIGHT_PT = PAGE_HEIGHT - 2 * PAGE_MARGIN - RULER_SIZE - TITLE_HEIGHT;

/**
 * Tiled, printable PDF chart: one page per tile (grid + row/col rulers,
 * bold every 10 like the editor), then a legend/materials page. Cells show
 * the 1-based palette number rather than the palette's Unicode symbol glyph
 * - pdfkit's bundled standard fonts don't reliably cover the shape glyphs
 * in `assignSymbols`' extended alphabet once a palette exceeds ~27 colors,
 * and numbers stay unambiguous at the small print size a tiled chart needs
 * anyway. The legend page spells out the full symbol/DMC code/name per row.
 *
 * Not optimized for very large patterns: each cell is its own vector+text
 * object (no run-length merging of same-color neighbors), so a 200x200
 * pattern produces a large multi-page file. Fine for typical/demo sizes;
 * worth revisiting if large patterns turn out to be common.
 */
export async function buildChartPdf(pattern: Pattern): Promise<Buffer> {
  const decoded = decodeGrid(pattern.grid, pattern.width);
  const counts = countPaletteUsage(pattern);
  const lattice = craftLattice(pattern.type, pattern.meta);
  if (hasLatticeOutline(lattice)) return buildPegboardPdf(pattern, decoded, counts, lattice);
  if (isOffsetLattice(lattice)) return buildBeadChartPdf(pattern, decoded, counts, lattice);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: PAGE_MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const tilesX = Math.max(1, Math.ceil(pattern.width / CELLS_PER_TILE_X));
    const tilesY = Math.max(1, Math.ceil(pattern.height / CELLS_PER_TILE_Y));
    const totalTiles = tilesX * tilesY;

    let pageIndex = 0;
    for (let tileY = 0; tileY < tilesY; tileY++) {
      for (let tileX = 0; tileX < tilesX; tileX++) {
        if (pageIndex > 0) doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
        pageIndex++;
        drawTilePage(doc, pattern, decoded, {
          startX: tileX * CELLS_PER_TILE_X,
          startY: tileY * CELLS_PER_TILE_Y,
          endX: Math.min(pattern.width, (tileX + 1) * CELLS_PER_TILE_X),
          endY: Math.min(pattern.height, (tileY + 1) * CELLS_PER_TILE_Y),
          pageLabel: `page ${pageIndex} of ${totalTiles}`,
        });
      }
    }

    doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
    drawLegendPage(doc, pattern, counts);

    doc.end();
  });
}

interface Tile {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pageLabel: string;
}

type PdfDoc = InstanceType<typeof PDFDocument>;

function drawTilePage(doc: PdfDoc, pattern: Pattern, decoded: Int16Array[], tile: Tile): void {
  const { startX, startY, endX, endY, pageLabel } = tile;
  const originX = PAGE_MARGIN + RULER_SIZE;
  const originY = PAGE_MARGIN + TITLE_HEIGHT;

  doc
    .fontSize(10)
    .fillColor('#000000')
    .text(
      `${pattern.name} — ${pageLabel} (columns ${startX + 1}-${endX}, rows ${startY + 1}-${endY})`,
      PAGE_MARGIN,
      PAGE_MARGIN,
      {
        width: PAGE_WIDTH - 2 * PAGE_MARGIN,
      },
    );

  doc.fontSize(6).fillColor('#666666');
  for (let x = startX; x < endX; x++) {
    if ((x + 1) % 10 !== 0 && x !== startX) continue;
    const px = originX + (x - startX) * CELL_PT;
    doc.text(String(x + 1), px, originY - 9, { width: CELL_PT, align: 'center' });
  }
  for (let y = startY; y < endY; y++) {
    if ((y + 1) % 10 !== 0 && y !== startY) continue;
    const py = originY + (y - startY) * CELL_PT;
    doc.text(String(y + 1), PAGE_MARGIN, py + 3, { width: RULER_SIZE - 3, align: 'right' });
  }

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      if (paletteIndex < 0 || !entry) continue;

      const px = originX + (x - startX) * CELL_PT;
      const py = originY + (y - startY) * CELL_PT;
      doc.rect(px, py, CELL_PT, CELL_PT).fill(entry.color.hex);
      doc
        .fontSize(7)
        .fillColor(contrastTextColor(entry.color.rgb))
        .text(String(paletteIndex + 1), px, py + 3, { width: CELL_PT, align: 'center' });
    }
  }

  const tileWidthPt = (endX - startX) * CELL_PT;
  const tileHeightPt = (endY - startY) * CELL_PT;
  drawPartialStitches(doc, pattern, tile, originX, originY);
  drawBackstitches(doc, pattern, tile, originX, originY, tileWidthPt, tileHeightPt);
  for (let x = startX; x <= endX; x++) {
    const bold = x % 10 === 0;
    const px = originX + (x - startX) * CELL_PT;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#999999' : '#cccccc')
      .moveTo(px, originY)
      .lineTo(px, originY + tileHeightPt)
      .stroke();
  }
  for (let y = startY; y <= endY; y++) {
    const bold = y % 10 === 0;
    const py = originY + (y - startY) * CELL_PT;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#999999' : '#cccccc')
      .moveTo(originX, py)
      .lineTo(originX + tileWidthPt, py)
      .stroke();
  }
}

/** Half and quarter stitches in this tile: a thick stroke in the thread colour, edged darker. */
function drawPartialStitches(
  doc: PdfDoc,
  pattern: Pattern,
  tile: Tile,
  originX: number,
  originY: number,
): void {
  const stitches = (pattern.meta.partialStitches ?? []).filter(
    (s) => s.x >= tile.startX && s.x < tile.endX && s.y >= tile.startY && s.y < tile.endY,
  );
  if (stitches.length === 0) return;
  doc.save();
  doc.lineCap('round');
  for (const pass of ['edge', 'colour'] as const) {
    for (const stitch of stitches) {
      const entry = pattern.palette[stitch.paletteIndex];
      if (!entry) continue;
      const [fx1, fy1, fx2, fy2] = PART_SEGMENT[stitch.part];
      const x = originX + (stitch.x - tile.startX) * CELL_PT;
      const y = originY + (stitch.y - tile.startY) * CELL_PT;
      doc
        .lineWidth(pass === 'edge' ? 4.2 : 3)
        .strokeColor(pass === 'edge' ? '#3a3530' : entry.color.hex)
        .moveTo(x + fx1 * CELL_PT, y + fy1 * CELL_PT)
        .lineTo(x + fx2 * CELL_PT, y + fy2 * CELL_PT)
        .stroke();
    }
  }
  doc.restore();
}

/**
 * Backstitch lines for one tile, clipped to it: a line crossing a page edge
 * shows on both pages, cut at the border, like on a printed chart.
 */
function drawBackstitches(
  doc: PdfDoc,
  pattern: Pattern,
  tile: Tile,
  originX: number,
  originY: number,
  tileWidthPt: number,
  tileHeightPt: number,
): void {
  const lines = pattern.meta.backstitches ?? [];
  if (lines.length === 0) return;
  doc.save();
  doc.rect(originX, originY, tileWidthPt, tileHeightPt).clip();
  doc.lineCap('round').lineWidth(1.6);
  for (const line of lines) {
    const entry = pattern.palette[line.paletteIndex];
    if (!entry) continue;
    const outside =
      Math.max(line.x1, line.x2) < tile.startX ||
      Math.min(line.x1, line.x2) > tile.endX ||
      Math.max(line.y1, line.y2) < tile.startY ||
      Math.min(line.y1, line.y2) > tile.endY;
    if (outside) continue;
    doc
      .strokeColor(entry.color.hex)
      .moveTo(
        originX + (line.x1 - tile.startX) * CELL_PT,
        originY + (line.y1 - tile.startY) * CELL_PT,
      )
      .lineTo(
        originX + (line.x2 - tile.startX) * CELL_PT,
        originY + (line.y2 - tile.startY) * CELL_PT,
      )
      .stroke();
  }
  doc.restore();
}

/**
 * Seed-bead weaving: tiled pages of beads on their staggered lattice, the
 * legend with grams to buy, then the word chart in the stitch's reading
 * order (peyote's strung rows 1 and 2 first).
 */
function buildBeadChartPdf(
  pattern: Pattern,
  decoded: Int16Array[],
  counts: number[],
  lattice: CellLattice,
): Promise<Buffer> {
  const beadW = CELL_PT;
  const beadH = CELL_PT * lattice.cellAspect;
  // Leave half a bead for the stagger along the offset direction.
  const perTileX = Math.max(
    1,
    Math.floor((CHART_WIDTH_PT - (lattice.offset === 'rows' ? beadW / 2 : 0)) / beadW),
  );
  const perTileY = Math.max(
    1,
    Math.floor((CHART_HEIGHT_PT - (lattice.offset === 'columns' ? beadH / 2 : 0)) / beadH),
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: PAGE_MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const tilesX = Math.max(1, Math.ceil(pattern.width / perTileX));
    const tilesY = Math.max(1, Math.ceil(pattern.height / perTileY));
    let pageIndex = 0;
    for (let tileY = 0; tileY < tilesY; tileY++) {
      for (let tileX = 0; tileX < tilesX; tileX++) {
        if (pageIndex > 0) doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
        pageIndex++;
        drawBeadTilePage(doc, pattern, decoded, lattice, {
          startX: tileX * perTileX,
          startY: tileY * perTileY,
          endX: Math.min(pattern.width, (tileX + 1) * perTileX),
          endY: Math.min(pattern.height, (tileY + 1) * perTileY),
          pageLabel: `page ${pageIndex} of ${tilesX * tilesY}`,
        });
      }
    }

    doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
    drawLegendPage(doc, pattern, counts);
    doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
    drawWordChart(doc, pattern, decoded, lattice);
    doc.end();
  });
}

function drawBeadTilePage(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  tile: Tile,
): void {
  const { startX, startY, endX, endY, pageLabel } = tile;
  const originX = PAGE_MARGIN + RULER_SIZE;
  const originY = PAGE_MARGIN + TITLE_HEIGHT;
  const a = lattice.cellAspect;
  // Tile coordinates: lattice units (cell widths) relative to the tile's first bead.
  const toX = (u: number) => originX + (u - startX) * CELL_PT;
  const toY = (v: number) => originY + (v - startY * a) * CELL_PT;
  const stitch = craftStitch(pattern.type, pattern.meta.beadStitch);

  doc
    .fontSize(10)
    .fillColor('#000000')
    .text(
      `${pattern.name} (${stitch?.label ?? ''}) - ${pageLabel} (columns ${startX + 1}-${endX}, rows ${startY + 1}-${endY})`,
      PAGE_MARGIN,
      PAGE_MARGIN,
      { width: PAGE_WIDTH - 2 * PAGE_MARGIN },
    );

  doc.fontSize(6).fillColor('#666666');
  for (let x = startX; x < endX; x++) {
    if ((x + 1) % 10 !== 0 && x !== startX) continue;
    const box = latticeCellBox(lattice, x, startY);
    doc.text(String(x + 1), toX(box.left), originY - 9, { width: CELL_PT, align: 'center' });
  }
  for (let y = startY; y < endY; y++) {
    if ((y + 1) % 10 !== 0 && y !== startY) continue;
    doc.text(String(y + 1), PAGE_MARGIN, toY(y * a) + (a * CELL_PT) / 2 - 3, {
      width: RULER_SIZE - 3,
      align: 'right',
    });
  }

  const gap = 1;
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const box = latticeCellBox(lattice, x, y);
      const left = toX(box.left) + gap / 2;
      const top = toY(box.top) + gap / 2;
      const w = box.width * CELL_PT - gap;
      const h = box.height * CELL_PT - gap;
      const radius = Math.min(w, h) * 0.3;
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      if (paletteIndex < 0 || !entry) {
        doc.roundedRect(left, top, w, h, radius).fill('#f4f1ec');
        continue;
      }
      doc.roundedRect(left, top, w, h, radius).fillAndStroke(entry.color.hex, '#888888');
      doc
        .fontSize(Math.min(7, h * 0.6))
        .fillColor(contrastTextColor(entry.color.rgb))
        .text(String(paletteIndex + 1), left, top + h / 2 - 2.6, { width: w, align: 'center' });
    }
  }

  // Bold guides every 10 beads, following the bead edges; clipped to this tile.
  const clipLeft = toX(startX);
  const clipTop = toY(startY * a);
  const clipRight = toX(endX + (lattice.offset === 'rows' ? 0.5 : 0));
  const clipBottom = toY((endY + (lattice.offset === 'columns' ? 0.5 : 0)) * a);
  doc.save();
  doc.rect(clipLeft - 1, clipTop - 1, clipRight - clipLeft + 2, clipBottom - clipTop + 2).clip();
  doc.lineWidth(0.9).strokeColor('#6b645b');
  for (const line of latticeGuideLines(lattice, pattern.width, pattern.height, 10)) {
    line.forEach((point, i) => {
      if (i === 0) doc.moveTo(toX(point.x), toY(point.y));
      else doc.lineTo(toX(point.x), toY(point.y));
    });
    doc.stroke();
  }
  doc.restore();
}

/** Points per millimetre. */
const PT_PER_MM = 72 / 25.4;
/** Largest peg pitch the numbered chart page is drawn at. */
const MAX_CHART_PITCH_PT = 20;

/**
 * A hexagon or round pegboard is one board: a numbered chart of the whole
 * board on one page, then - when it fits on the paper - the board at real
 * size (peg pitch = the bead line's bead size) to lay under a clear
 * pegboard, then the legend.
 */
function buildPegboardPdf(
  pattern: Pattern,
  decoded: Int16Array[],
  counts: number[],
  lattice: CellLattice,
): Promise<Buffer> {
  const extent = latticeExtent(lattice, pattern.width, pattern.height);
  const fitPitch = Math.min(CHART_WIDTH_PT / extent.width, CHART_HEIGHT_PT / extent.height);
  const catalogue =
    findBeadCatalogue(pattern.meta.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  const beadSizeMm = catalogue?.beadSizeMm ?? 5;
  const realPitch = beadSizeMm * PT_PER_MM;
  const board = craftBoard(pattern.type, pattern.meta.boardShape);
  const pegs = latticeCellCount(lattice, pattern.width, pattern.height);
  const boardLabel = `${board?.label ?? ''} pegboard, ${pattern.width} pegs across, ${pegs} pegs`;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: PAGE_MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawPegboard(doc, pattern, decoded, lattice, Math.min(fitPitch, MAX_CHART_PITCH_PT), {
      title: `${pattern.name} - ${boardLabel}`,
      numbers: true,
    });
    if (realPitch <= fitPitch) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      drawPegboard(doc, pattern, decoded, lattice, realPitch, {
        title:
          `${pattern.name} - actual size (${beadSizeMm} mm pegs). Print at 100% ` +
          '("actual size", no scaling) and lay it under a clear pegboard.',
        numbers: realPitch >= 10,
      });
    }
    doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
    drawLegendPage(doc, pattern, counts);
    doc.end();
  });
}

/** Every peg of a shaped board, centred on the page at `pitch` points per peg, and its outline. */
function drawPegboard(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  pitch: number,
  options: { title: string; numbers: boolean },
): void {
  doc
    .fontSize(10)
    .fillColor('#000000')
    .text(options.title, PAGE_MARGIN, PAGE_MARGIN, { width: PAGE_WIDTH - 2 * PAGE_MARGIN });
  const extent = latticeExtent(lattice, pattern.width, pattern.height);
  const originX = (PAGE_WIDTH - extent.width * pitch) / 2;
  const originY = PAGE_MARGIN + TITLE_HEIGHT + RULER_SIZE;
  const radius = pitch * 0.45;
  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      if (!latticeHasCell(lattice, x, y, pattern.width, pattern.height)) continue;
      const centre = latticeCellCentre(lattice, x, y);
      const cx = originX + centre.x * pitch;
      const cy = originY + centre.y * pitch;
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      if (paletteIndex < 0 || !entry) {
        doc.circle(cx, cy, radius * 0.35).fill('#d8d2c8');
        continue;
      }
      doc.circle(cx, cy, radius).fillAndStroke(entry.color.hex, '#888888');
      if (options.numbers) {
        doc
          .fontSize(Math.min(7, pitch * 0.45))
          .fillColor(contrastTextColor(entry.color.rgb))
          .text(String(paletteIndex + 1), cx - pitch / 2, cy - pitch * 0.18, {
            width: pitch,
            align: 'center',
          });
      }
    }
  }
  const outline = latticeOutlinePolygon(lattice, pattern.width, pattern.height);
  if (outline) {
    doc.lineWidth(0.9).strokeColor('#6b645b');
    outline.forEach((point, i) => {
      const px = originX + point.x * pitch;
      const py = originY + point.y * pitch;
      if (i === 0) doc.moveTo(px, py);
      else doc.lineTo(px, py);
    });
    doc.closePath().stroke();
  }
}

/** The word chart: a colour key, then every row in working order. */
function drawWordChart(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
): void {
  if (lattice.offset === 'none') return;
  const stitch = craftStitch(pattern.type, pattern.meta.beadStitch);
  const rows = wordChart(decoded, pattern.width, pattern.height, lattice.offset);
  const textWidth = PAGE_WIDTH - 2 * PAGE_MARGIN;

  doc
    .fontSize(14)
    .fillColor('#000000')
    .text(`Word chart - ${stitch?.label ?? 'bead weaving'}`, PAGE_MARGIN, PAGE_MARGIN);
  doc.moveDown(0.5).fontSize(9);
  doc.text(
    lattice.offset === 'columns'
      ? 'Flat even-count peyote, worked from the top of the chart. Pick up the beads for rows 1 and 2 ' +
          'together as one string, then add one bead per stitch (1-drop), turning at each edge. ' +
          'L-R means left to right.'
      : 'Brick stitch, worked from the top of the chart: row 1 is the ladder row; each following ' +
          'row is worked back the other way. L-R means left to right.',
    { width: textWidth },
  );
  doc.moveDown(0.5);
  doc.fontSize(11).text('Key', { width: textWidth });
  doc.fontSize(9);
  pattern.palette.forEach((entry, index) => {
    doc.text(`${beadLetter(index)} = #${index + 1}  ${catalogueLabel(entry.color)}`, {
      width: textWidth,
    });
  });
  doc.moveDown(0.5);
  doc.fontSize(11).text('Rows', { width: textWidth });
  doc.fontSize(9);
  for (const row of rows) {
    doc.text(formatWordChartRow(row, { ascii: true }), { width: textWidth });
  }
}

function drawLegendPage(doc: PdfDoc, pattern: Pattern, counts: number[]): void {
  doc.fontSize(14).fillColor('#000000').text('Legend & materials list', PAGE_MARGIN, PAGE_MARGIN);

  let cursorY = PAGE_MARGIN + 30;
  doc.fontSize(9);
  pattern.palette.forEach((entry, index) => {
    if (cursorY > PAGE_HEIGHT - PAGE_MARGIN - 16) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      cursorY = PAGE_MARGIN;
    }

    doc.rect(PAGE_MARGIN, cursorY, 14, 14).fill(entry.color.hex);
    const { color } = entry;
    const label = catalogueLabel(color);
    // Seed beads are bought by weight: say how many grams (spares included).
    const estimate = estimateMaterial(pattern.type, counts[index]);
    const grams = estimate?.unit === 'gram' ? `  (about ${estimate.quantity} g)` : '';
    doc
      .fillColor('#000000')
      .text(
        `#${index + 1}  (symbol "${entry.symbol}")  ${label}  —  ${counts[index]}${grams}`,
        PAGE_MARGIN + 20,
        cursorY + 2,
      );
    cursorY += 18;
  });

  const partialCounts = partialCountByIndex(pattern.meta.partialStitches, pattern.palette.length);
  if (partialCounts.some((count) => count > 0)) {
    cursorY += 12;
    doc.fontSize(11).fillColor('#000000').text('Half and quarter stitches', PAGE_MARGIN, cursorY);
    cursorY += 18;
    doc.fontSize(9);
    partialCounts.forEach((count, index) => {
      if (count <= 0) return;
      if (cursorY > PAGE_HEIGHT - PAGE_MARGIN - 16) {
        doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
        cursorY = PAGE_MARGIN;
      }
      doc
        .fillColor('#000000')
        .text(
          `#${index + 1}  ${count} partial ${count === 1 ? 'stitch' : 'stitches'}`,
          PAGE_MARGIN + 20,
          cursorY + 2,
        );
      cursorY += 18;
    });
  }

  const lengths = backstitchLengthByIndex(pattern.meta.backstitches, pattern.palette.length);
  if (lengths.some((length) => length > 0)) {
    cursorY += 12;
    doc.fontSize(11).fillColor('#000000').text('Backstitch', PAGE_MARGIN, cursorY);
    cursorY += 18;
    doc.fontSize(9);
    lengths.forEach((length, index) => {
      if (length <= 0) return;
      if (cursorY > PAGE_HEIGHT - PAGE_MARGIN - 16) {
        doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
        cursorY = PAGE_MARGIN;
      }
      const entry = pattern.palette[index];
      doc.rect(PAGE_MARGIN, cursorY + 6, 14, 2).fill(entry.color.hex);
      doc
        .fillColor('#000000')
        .text(`#${index + 1}  ${Math.round(length)} cells of line`, PAGE_MARGIN + 20, cursorY + 2);
      cursorY += 18;
    });
  }
}
