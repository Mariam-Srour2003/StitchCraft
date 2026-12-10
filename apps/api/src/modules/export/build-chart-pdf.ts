import PDFDocument from 'pdfkit';

import {
  c2cRowStarts,
  colorLetter,
  contrastTextColor,
  craftProfile,
  writtenInstructions,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  decodeGrid,
  catalogueLabel,
  PART_SEGMENT,
  partialCountByIndex,
} from '@hobbygrid/types';

import { countPaletteUsage } from './count-palette-usage';

const PAGE_WIDTH = 612; // US Letter, points
const PAGE_HEIGHT = 792;
const PAGE_MARGIN = 36;
const RULER_SIZE = 18;
const TITLE_HEIGHT = 24;
const CELL_PT = 14;
/** Palette numbers sit at this offset from a cell's top (7 pt text spans about 3-8 pt). */
const SYMBOL_TOP_PT = 3;
/**
 * C2C row numbers: smaller, bold, on a white tab along the bottom of the
 * row's first cell, below the palette number (which ends about 8 pt down),
 * so both read on any colour.
 */
export const ROW_NUMBER_FONT_PT = 4.5;
export const ROW_NUMBER_TOP_PT = 9.4;
const CELLS_PER_TILE_X = Math.floor((PAGE_WIDTH - 2 * PAGE_MARGIN - RULER_SIZE) / CELL_PT);
const CELLS_PER_TILE_Y = Math.floor(
  (PAGE_HEIGHT - 2 * PAGE_MARGIN - RULER_SIZE - TITLE_HEIGHT) / CELL_PT,
);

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

    if (craftProfile(pattern.type).instructions) {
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

  // Filet charts show filled blocks solid and open mesh as a small square,
  // whatever the thread colour (usually white, which wouldn't show).
  const mesh = craftProfile(pattern.type).view.read === 'filet';
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      const px = originX + (x - startX) * CELL_PT;
      const py = originY + (y - startY) * CELL_PT;
      if (mesh) {
        if (paletteIndex >= 0) doc.rect(px, py, CELL_PT, CELL_PT).fill('#2b2622');
        else
          doc
            .lineWidth(0.4)
            .rect(px + CELL_PT * 0.3, py + CELL_PT * 0.3, CELL_PT * 0.4, CELL_PT * 0.4)
            .stroke('#8a8178');
        continue;
      }
      if (paletteIndex < 0 || !entry) continue;

      doc.rect(px, py, CELL_PT, CELL_PT).fill(entry.color.hex);
      doc
        .fontSize(7)
        .fillColor(contrastTextColor(entry.color.rgb))
        .text(String(paletteIndex + 1), px, py + SYMBOL_TOP_PT, {
          width: CELL_PT,
          align: 'center',
        });
    }
  }
  drawC2cRowNumbers(doc, pattern, tile, originX, originY);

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

/**
 * Corner-to-corner crochet: each diagonal's row number in the cell where
 * that row starts, as the web viewer's overlay places it (`c2cRowStarts`:
 * along the bottom edge, then up the left edge). The viewer draws it over
 * the cell's centre; on paper the cell's palette number must stay readable,
 * so here it goes on a small white tab along the bottom of that cell,
 * beneath the palette number.
 */
function drawC2cRowNumbers(
  doc: PdfDoc,
  pattern: Pattern,
  tile: Tile,
  originX: number,
  originY: number,
): void {
  if (craftProfile(pattern.type).instructions?.layout !== 'diagonals') return;
  const starts = c2cRowStarts(pattern.width, pattern.height).filter(
    (s) => s.x >= tile.startX && s.x < tile.endX && s.y >= tile.startY && s.y < tile.endY,
  );
  if (starts.length === 0) return;
  doc.save();
  doc.font('Helvetica-Bold').fontSize(ROW_NUMBER_FONT_PT);
  for (const start of starts) {
    const label = String(start.row);
    const px = originX + (start.x - tile.startX) * CELL_PT;
    const py = originY + (start.y - tile.startY) * CELL_PT;
    const width = Math.min(CELL_PT - 1, doc.widthOfString(label) + 1.6);
    doc
      .roundedRect(
        px + (CELL_PT - width) / 2,
        py + ROW_NUMBER_TOP_PT - 0.6,
        width,
        ROW_NUMBER_FONT_PT,
        1,
      )
      .fill('#ffffff');
    doc.fillColor('#1f1b17').text(label, px, py + ROW_NUMBER_TOP_PT, {
      width: CELL_PT,
      align: 'center',
      lineBreak: false,
    });
  }
  doc.restore();
  doc.font('Helvetica');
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
 * Knitting and crochet: the chart written out in words, laid out as the
 * craft's profile says (rows, C2C diagonals or filet mesh), flat or in the
 * round as the pattern says, with a key from the letters to the colours.
 */
function drawRowInstructions(doc: PdfDoc, pattern: Pattern, decoded: Int16Array[]): void {
  const written = writtenInstructions(pattern.type, decoded, pattern.meta.knitMethod ?? 'flat');
  if (!written) return;
  const textWidth = PAGE_WIDTH - 2 * PAGE_MARGIN;
  const bottom = PAGE_HEIGHT - PAGE_MARGIN;

  doc.fontSize(14).fillColor('#000000').text(pdfText(written.title), PAGE_MARGIN, PAGE_MARGIN);
  doc
    .fontSize(9)
    .fillColor('#444444')
    .text(pdfText(written.notes.join(' ')), PAGE_MARGIN, PAGE_MARGIN + 22, { width: textWidth });
  let cursorY = doc.y + 10;

  doc.fontSize(9);
  if (written.colorKey) {
    const used = new Set(written.lines.flatMap((line) => line.colors));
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
  } else if (pattern.palette[0]) {
    doc
      .fillColor('#000000')
      .text(`Thread: ${catalogueLabel(pattern.palette[0].color)}`, PAGE_MARGIN, cursorY);
    cursorY += 14;
  }
  cursorY += 8;

  for (const line of written.lines) {
    const text = pdfText(line.text);
    const height = doc.heightOfString(text, { width: textWidth });
    if (cursorY + height > bottom) {
      doc.addPage({ size: 'LETTER', margin: PAGE_MARGIN });
      cursorY = PAGE_MARGIN;
    }
    doc.fillColor('#000000').text(text, PAGE_MARGIN, cursorY, { width: textWidth });
    cursorY += height + 3;
  }
}

/**
 * pdfkit's standard fonts only cover Windows-1252, which has no arrows: the
 * C2C row directions are spelled out instead ("Row 5 (up-right, increase)").
 */
export function pdfText(text: string): string {
  return text.replace(/↗/g, 'up-right').replace(/↙/g, 'down-left');
}
