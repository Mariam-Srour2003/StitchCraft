import PDFDocument from 'pdfkit';

import {
  cellAspectFor,
  colorLetter,
  contrastTextColor,
  craftProfile,
  finishedSizeCm,
  rowInstructions,
  storedGauge,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  decodeGrid,
  catalogueLabel,
  PART_SEGMENT,
  partialCountByIndex,
} from '@hobbygrid/types';

import {
  cellRect,
  chartLayout,
  chartPageCount,
  PAGE_HEIGHT,
  PAGE_MARGIN,
  PAGE_WIDTH,
  RULER_SIZE,
  symbolFontSize,
  type ChartLayout,
} from './chart-pdf-layout';
import { countPaletteUsage } from './count-palette-usage';

/**
 * The chart pages' geometry for a pattern: cells shaped by the craft's cell
 * aspect (the pattern's gauge for knitting, square otherwise).
 */
export function chartPdfLayout(pattern: Pattern): ChartLayout & {
  tilesX: number;
  tilesY: number;
  totalTiles: number;
} {
  const layout = chartLayout(cellAspectFor(pattern.type, pattern.meta));
  const pages = chartPageCount(layout, pattern.width, pattern.height);
  return { ...layout, tilesX: pages.tilesX, tilesY: pages.tilesY, totalTiles: pages.total };
}

/**
 * Tiled, printable PDF chart: one page per tile (grid + row/col rulers,
 * bold every 10 like the editor), then a legend/materials page. Cells have
 * the same shape as on the canvas (`cellAspectFor`): square for most
 * crafts, wider than tall for knitting, so the chart looks like the piece. Cells show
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

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: PAGE_MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const layout = chartPdfLayout(pattern);
    const { tilesX, tilesY, totalTiles, cellsPerPageX, cellsPerPageY } = layout;

    let pageIndex = 0;
    for (let tileY = 0; tileY < tilesY; tileY++) {
      for (let tileX = 0; tileX < tilesX; tileX++) {
        if (pageIndex > 0) doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
        pageIndex++;
        drawTilePage(doc, pattern, decoded, layout, {
          startX: tileX * cellsPerPageX,
          startY: tileY * cellsPerPageY,
          endX: Math.min(pattern.width, (tileX + 1) * cellsPerPageX),
          endY: Math.min(pattern.height, (tileY + 1) * cellsPerPageY),
          pageLabel: `page ${pageIndex} of ${totalTiles}`,
        });
      }
    }

    doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
    drawLegendPage(doc, pattern, counts);

    if (craftProfile(pattern.type).rowInstructions) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      drawRowInstructions(doc, pattern, decoded);
    }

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

function drawTilePage(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: Int16Array[],
  layout: ChartLayout,
  tile: Tile,
): void {
  const { startX, startY, endX, endY, pageLabel } = tile;
  const { originX, originY, cellWidth, cellHeight } = layout;
  const symbolSize = symbolFontSize(layout);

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
    const px = originX + (x - startX) * cellWidth;
    doc.text(String(x + 1), px, originY - 9, { width: cellWidth, align: 'center' });
  }
  for (let y = startY; y < endY; y++) {
    if ((y + 1) % 10 !== 0 && y !== startY) continue;
    const py = originY + (y - startY) * cellHeight;
    // Vertically centred on the row (3 pt down in a 14 pt row).
    doc.text(String(y + 1), PAGE_MARGIN, py + (cellHeight - 8) / 2, {
      width: RULER_SIZE - 3,
      align: 'right',
    });
  }

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      if (paletteIndex < 0 || !entry) continue;

      const cell = cellRect(layout, x - startX, y - startY);
      doc.rect(cell.x, cell.y, cell.width, cell.height).fill(entry.color.hex);
      // Centred in the cell, sized to its shorter side (7 pt, 3 pt down in a 14 pt square).
      doc
        .fontSize(symbolSize)
        .fillColor(contrastTextColor(entry.color.rgb))
        .text(String(paletteIndex + 1), cell.x, cell.y + (cell.height - symbolSize - 1) / 2, {
          width: cell.width,
          align: 'center',
        });
    }
  }

  const tileWidthPt = (endX - startX) * cellWidth;
  const tileHeightPt = (endY - startY) * cellHeight;
  drawPartialStitches(doc, pattern, tile, layout);
  drawBackstitches(doc, pattern, tile, layout, tileWidthPt, tileHeightPt);
  for (let x = startX; x <= endX; x++) {
    const bold = x % 10 === 0;
    const px = originX + (x - startX) * cellWidth;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#999999' : '#cccccc')
      .moveTo(px, originY)
      .lineTo(px, originY + tileHeightPt)
      .stroke();
  }
  for (let y = startY; y <= endY; y++) {
    const bold = y % 10 === 0;
    const py = originY + (y - startY) * cellHeight;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#999999' : '#cccccc')
      .moveTo(originX, py)
      .lineTo(originX + tileWidthPt, py)
      .stroke();
  }
}

/** Half and quarter stitches in this tile: a thick stroke in the thread colour, edged darker. */
function drawPartialStitches(doc: PdfDoc, pattern: Pattern, tile: Tile, layout: ChartLayout): void {
  const { originX, originY, cellWidth, cellHeight } = layout;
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
      const x = originX + (stitch.x - tile.startX) * cellWidth;
      const y = originY + (stitch.y - tile.startY) * cellHeight;
      doc
        .lineWidth(pass === 'edge' ? 4.2 : 3)
        .strokeColor(pass === 'edge' ? '#3a3530' : entry.color.hex)
        .moveTo(x + fx1 * cellWidth, y + fy1 * cellHeight)
        .lineTo(x + fx2 * cellWidth, y + fy2 * cellHeight)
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
  layout: ChartLayout,
  tileWidthPt: number,
  tileHeightPt: number,
): void {
  const { originX, originY, cellWidth, cellHeight } = layout;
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
        originX + (line.x1 - tile.startX) * cellWidth,
        originY + (line.y1 - tile.startY) * cellHeight,
      )
      .lineTo(
        originX + (line.x2 - tile.startX) * cellWidth,
        originY + (line.y2 - tile.startY) * cellHeight,
      )
      .stroke();
  }
  doc.restore();
}

function drawLegendPage(doc: PdfDoc, pattern: Pattern, counts: number[]): void {
  doc.fontSize(14).fillColor('#000000').text('Legend & materials list', PAGE_MARGIN, PAGE_MARGIN);

  let cursorY = PAGE_MARGIN + 30;
  const sizeNote = finishedSizeNote(pattern);
  if (sizeNote) {
    doc
      .fontSize(9)
      .fillColor('#444444')
      .text(sizeNote, PAGE_MARGIN, cursorY, { width: PAGE_WIDTH - 2 * PAGE_MARGIN });
    cursorY = doc.y + 12;
  }
  doc.fontSize(9);
  pattern.palette.forEach((entry, index) => {
    if (cursorY > PAGE_HEIGHT - PAGE_MARGIN - 16) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      cursorY = PAGE_MARGIN;
    }

    doc.rect(PAGE_MARGIN, cursorY, 14, 14).fill(entry.color.hex);
    const { color } = entry;
    const label = catalogueLabel(color);
    doc
      .fillColor('#000000')
      .text(
        `#${index + 1}  (symbol "${entry.symbol}")  ${label}  —  ${counts[index]}`,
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

/**
 * For a pattern that stores its own gauge: the finished size at that gauge,
 * and a reminder that the chart's cells already have the stitches' shape.
 * Null otherwise (square crafts, or no gauge saved), leaving the legend as it was.
 */
export function finishedSizeNote(pattern: Pattern): string | null {
  const gauge = storedGauge(pattern.type, pattern.meta);
  if (!gauge) return null;
  const { widthCm, heightCm } = finishedSizeCm(pattern.width, pattern.height, gauge);
  const inches = (cm: number) => (cm / 2.54).toFixed(1);
  return (
    `Finished size at ${gauge.stitches} sts x ${gauge.rows} rows per 10 cm: ` +
    `${widthCm.toFixed(1)} x ${heightCm.toFixed(1)} cm ` +
    `(${inches(widthCm)} x ${inches(heightCm)} in), ${pattern.width} stitches x ${pattern.height} rows. ` +
    'Chart cells are drawn in the proportions of your stitches, so the chart looks like the ' +
    'finished piece.'
  );
}

/**
 * Knitting: the chart written out row by row, in knitting order (row 1 at
 * the bottom), flat or in the round as the pattern says, with a key from
 * the letters to the colours.
 */
function drawRowInstructions(doc: PdfDoc, pattern: Pattern, decoded: Int16Array[]): void {
  const method = pattern.meta.knitMethod ?? 'flat';
  const lines = rowInstructions(decoded, method);
  const textWidth = PAGE_WIDTH - 2 * PAGE_MARGIN;
  const bottom = PAGE_HEIGHT - PAGE_MARGIN;

  doc
    .fontSize(14)
    .fillColor('#000000')
    .text(
      method === 'round' ? 'Round by round (in the round)' : 'Row by row (flat)',
      PAGE_MARGIN,
      PAGE_MARGIN,
    );
  doc
    .fontSize(9)
    .fillColor('#444444')
    .text(
      method === 'round'
        ? 'Round 1 is the bottom of the chart. Every round is read right to left.'
        : 'Row 1 is the bottom of the chart. Right-side (RS) rows are read right to left, ' +
            'wrong-side (WS) rows left to right.',
      PAGE_MARGIN,
      PAGE_MARGIN + 22,
      { width: textWidth },
    );
  let cursorY = doc.y + 10;

  const used = new Set(lines.flatMap((line) => line.runs.map((run) => run.color)));
  doc.fontSize(9);
  for (const entry of pattern.palette) {
    if (!used.has(entry.index)) continue;
    if (cursorY > bottom - 16) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      cursorY = PAGE_MARGIN;
    }
    doc.rect(PAGE_MARGIN, cursorY, 10, 10).fill(entry.color.hex);
    doc
      .fillColor('#000000')
      .text(
        `${colorLetter(entry.index)} = #${entry.index + 1}  ${catalogueLabel(entry.color)}`,
        PAGE_MARGIN + 16,
        cursorY + 1,
      );
    cursorY += 14;
  }
  cursorY += 8;

  for (const line of lines) {
    const height = doc.heightOfString(line.text, { width: textWidth });
    if (cursorY + height > bottom) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      cursorY = PAGE_MARGIN;
    }
    doc.fillColor('#000000').text(line.text, PAGE_MARGIN, cursorY, { width: textWidth });
    cursorY += height + 3;
  }
}
