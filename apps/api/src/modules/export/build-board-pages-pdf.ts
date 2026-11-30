import PDFDocument from 'pdfkit';

import {
  contrastTextColor,
  DEFAULT_BEAD_CATALOGUE_ID,
  defaultBoardPegs,
  findBeadCatalogue,
  mmToPoints,
  splitIntoBoards,
} from '@hobbygrid/color';
import type { BoardTile } from '@hobbygrid/color';
import type { BeadCatalogue, BoardPaper, Pattern, PaletteEntry } from '@hobbygrid/types';
import { catalogueLabel, decodeGrid } from '@hobbygrid/types';

import { countPaletteUsage } from './count-palette-usage';

/** Paper sizes in points (portrait). */
const PAPER: Record<BoardPaper, { size: 'A4' | 'LETTER'; width: number; height: number }> = {
  a4: { size: 'A4', width: 595.28, height: 841.89 },
  letter: { size: 'LETTER', width: 612, height: 792 },
};

const MARGIN = 36;
const FOOTER_HEIGHT = 22;
const CALIBRATION_MM = 50;
const PRINT_AT_ACTUAL_SIZE = "Print at 100% / Actual size — not 'Fit to page'";

type PdfDoc = InstanceType<typeof PDFDocument>;

export interface BoardPagesOptions {
  paper?: BoardPaper;
}

/**
 * Printable pegboard templates for a fuse-bead pattern: a board map, then
 * one page per pegboard drawn at real size, to lay under a clear pegboard.
 *
 * Page 1 shows the whole design with the board grid and labels (A1, A2,
 * B1...), the bead line and board size, bead counts, the print-at-100%
 * instruction and a 5 cm calibration line. Each following page draws one
 * board with a peg pitch equal to the bead size in millimetres, so a bead
 * on the page sits under its peg. Pages are built with zero pdfkit margins
 * and every text call stays inside the page, so pdfkit never adds pages on
 * its own and the page count is always 1 + boards.
 */
export async function buildBoardPagesPdf(
  pattern: Pattern,
  options: BoardPagesOptions = {},
): Promise<Buffer> {
  const paper = PAPER[options.paper ?? 'a4'];
  const catalogue = beadCatalogueOf(pattern);
  const layout = splitIntoBoards(pattern.width, pattern.height, boardPegsOf(pattern, catalogue));
  const decoded = decodeGrid(pattern.grid, pattern.width);
  const counts = countPaletteUsage(pattern);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: paper.size, margin: 0 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const page: PageBox = { width: paper.width, height: paper.height };
    const total = layout.boards.length + 1;
    drawBoardMap(doc, page, pattern, catalogue, layout, counts);
    drawFooter(doc, page, `Page 1 of ${total}`);

    layout.boards.forEach((board, index) => {
      doc.addPage({ size: paper.size, margin: 0 });
      drawBoardPage(doc, page, pattern, catalogue, decoded, layout, board);
      drawFooter(doc, page, `Page ${index + 2} of ${total}`);
    });

    doc.end();
  });
}

/** The pattern's bead line, falling back to the default line like the editor does. */
function beadCatalogueOf(pattern: Pattern): BeadCatalogue {
  const catalogue =
    findBeadCatalogue(pattern.meta.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  if (!catalogue) throw new Error('The default bead catalogue is missing');
  return catalogue;
}

function boardPegsOf(pattern: Pattern, catalogue: BeadCatalogue): number {
  return pattern.meta.boardPegs ?? defaultBoardPegs(catalogue.beadSizeMm);
}

/** Beads of each palette colour on one board, in palette order. */
export function countBoardBeads(
  decoded: readonly Int16Array[],
  board: Pick<BoardTile, 'x' | 'y' | 'width' | 'height'>,
  paletteLength: number,
): number[] {
  const counts = new Array<number>(paletteLength).fill(0);
  for (let y = board.y; y < board.y + board.height; y++) {
    const row = decoded[y];
    if (!row) continue;
    for (let x = board.x; x < board.x + board.width; x++) {
      const index = row[x];
      if (index >= 0 && index < paletteLength) counts[index]++;
    }
  }
  return counts;
}

/**
 * The glyph printed on a bead: the palette symbol when the standard PDF
 * fonts can draw it (letters and digits - the first 26 symbols), otherwise
 * the 1-based palette number, as on the chart PDF.
 */
export function beadGlyph(entry: PaletteEntry, index: number): string {
  return /^[\x21-\x7e]$/.test(entry.symbol) ? entry.symbol : String(index + 1);
}

interface PageBox {
  width: number;
  height: number;
}

interface BoardLayoutInfo {
  boardPegs: number;
  across: number;
  down: number;
  boards: BoardTile[];
}

function boardSizeText(catalogue: BeadCatalogue, pegs: number): string {
  const mm = round1(pegs * catalogue.beadSizeMm);
  return `${pegs} × ${pegs} pegs (${mm} × ${mm} mm)`;
}

function drawBoardMap(
  doc: PdfDoc,
  page: PageBox,
  pattern: Pattern,
  catalogue: BeadCatalogue,
  layout: BoardLayoutInfo,
  counts: number[],
): void {
  const contentWidth = page.width - 2 * MARGIN;
  let y = MARGIN;

  doc.font('Helvetica-Bold').fontSize(16).fillColor('#000000');
  doc.text(`${pattern.name} — board map`, MARGIN, y, { width: contentWidth, lineBreak: false });
  y += 24;

  const totalBeads = counts.reduce((sum, n) => sum + n, 0);
  const coloursUsed = counts.filter((n) => n > 0).length;
  const boardsLine =
    layout.boards.length === 1
      ? '1 board'
      : `${layout.across} across × ${layout.down} down = ${layout.boards.length} boards`;
  doc.font('Helvetica').fontSize(10);
  for (const line of [
    `Bead line: ${catalogue.line} (${catalogue.beadSizeMm} mm beads)`,
    `Board: ${boardSizeText(catalogue, layout.boardPegs)} — ${boardsLine}`,
    `Design: ${pattern.width} × ${pattern.height} beads — ${formatCount(totalBeads)} beads in ${coloursUsed} ${coloursUsed === 1 ? 'colour' : 'colours'}`,
  ]) {
    doc.text(line, MARGIN, y, { width: contentWidth, lineBreak: false });
    y += 14;
  }

  y += 6;
  y = drawPrintInstruction(doc, MARGIN, y, contentWidth);
  y += 8;

  // The whole design, scaled to fit, with the board grid on top.
  const keyEntries = keyEntriesFor(pattern, counts);
  const keyMinHeight = 20 + Math.min(keyEntries.length, 12) * 12;
  const mapMaxHeight = Math.max(
    80,
    page.height - MARGIN - FOOTER_HEIGHT - y - keyMinHeight - 16 - 14,
  );
  const scale = Math.min(contentWidth / pattern.width, mapMaxHeight / pattern.height);
  const mapWidth = pattern.width * scale;
  const mapHeight = pattern.height * scale;
  const mapX = MARGIN + (contentWidth - mapWidth) / 2;
  const mapY = y;
  drawDesignThumbnail(doc, pattern, mapX, mapY, scale);
  drawBoardGrid(doc, layout, mapX, mapY, scale, mapWidth, mapHeight);
  y = mapY + mapHeight + 16;

  doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000');
  doc.text('Beads by colour', MARGIN, y, { lineBreak: false });
  y += 16;
  drawColourKey(doc, keyEntries, MARGIN, y, contentWidth, page.height - MARGIN - FOOTER_HEIGHT - y);
}

/** The bold print-at-100% notice with the 5 cm calibration line under it; returns the next y. */
function drawPrintInstruction(doc: PdfDoc, x: number, y: number, width: number): number {
  const boxHeight = 52;
  doc.save();
  doc.rect(x, y, width, boxHeight).lineWidth(1).fillAndStroke('#fff8e1', '#e0a800');
  doc.restore();
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000');
  doc.text(PRINT_AT_ACTUAL_SIZE, x + 10, y + 8, { width: width - 20, lineBreak: false });
  drawCalibrationLine(doc, x + 10, y + 34);
  doc.font('Helvetica').fontSize(8.5).fillColor('#333333');
  doc.text(
    'This line must measure exactly 5 cm. If it does not, the boards will not match your pegboard.',
    x + 10 + mmToPoints(CALIBRATION_MM) + 30,
    y + 30,
    { width: width - mmToPoints(CALIBRATION_MM) - 50, lineBreak: false, ellipsis: true },
  );
  return y + boxHeight;
}

/** A 5 cm line with end ticks and a centimetre scale, starting at (x, y). */
function drawCalibrationLine(doc: PdfDoc, x: number, y: number): void {
  const length = mmToPoints(CALIBRATION_MM);
  doc.save();
  doc.lineWidth(1).strokeColor('#000000');
  doc
    .moveTo(x, y)
    .lineTo(x + length, y)
    .stroke();
  for (let cm = 0; cm <= 5; cm++) {
    const tick = cm === 0 || cm === 5 ? 5 : 3;
    const tx = x + mmToPoints(cm * 10);
    doc.lineWidth(cm === 0 || cm === 5 ? 1 : 0.5);
    doc
      .moveTo(tx, y - tick)
      .lineTo(tx, y + tick)
      .stroke();
  }
  doc.restore();
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#000000');
  doc.text('5 cm', x + length + 4, y - 3.5, { lineBreak: false });
}

/** Every run of beads as one rectangle on a light background (empty cells stay light). */
function drawDesignThumbnail(
  doc: PdfDoc,
  pattern: Pattern,
  originX: number,
  originY: number,
  scale: number,
): void {
  doc.rect(originX, originY, pattern.width * scale, pattern.height * scale).fill('#f3f3f3');
  pattern.grid.forEach((row, y) => {
    let x = 0;
    for (const [index, length] of row) {
      const entry = index === null ? undefined : pattern.palette[index];
      if (entry) {
        // A hair wider than the run hides anti-aliasing seams between runs.
        doc
          .rect(originX + x * scale, originY + y * scale, length * scale + 0.15, scale + 0.15)
          .fill(entry.color.hex);
      }
      x += length;
    }
  });
}

function drawBoardGrid(
  doc: PdfDoc,
  layout: BoardLayoutInfo,
  originX: number,
  originY: number,
  scale: number,
  mapWidth: number,
  mapHeight: number,
): void {
  doc.save();
  doc.lineWidth(1.5).strokeColor('#1f1f1f');
  doc.rect(originX, originY, mapWidth, mapHeight).stroke();
  for (let c = 1; c < layout.across; c++) {
    const x = originX + c * layout.boardPegs * scale;
    doc
      .moveTo(x, originY)
      .lineTo(x, originY + mapHeight)
      .stroke();
  }
  for (let r = 1; r < layout.down; r++) {
    const y = originY + r * layout.boardPegs * scale;
    doc
      .moveTo(originX, y)
      .lineTo(originX + mapWidth, y)
      .stroke();
  }
  doc.restore();

  for (const board of layout.boards) {
    const width = board.width * scale;
    const height = board.height * scale;
    const fontSize = Math.max(6, Math.min(18, Math.min(width, height) * 0.35));
    doc.font('Helvetica-Bold').fontSize(fontSize);
    const labelWidth = doc.widthOfString(board.label) + fontSize * 0.6;
    const labelHeight = fontSize * 1.25;
    const cx = originX + board.x * scale + width / 2;
    const cy = originY + board.y * scale + height / 2;
    doc.save();
    doc.fillOpacity(0.85);
    doc
      .roundedRect(cx - labelWidth / 2, cy - labelHeight / 2, labelWidth, labelHeight, 2)
      .fill('#ffffff');
    doc.restore();
    doc.fillColor('#000000').text(board.label, cx - labelWidth / 2, cy - fontSize * 0.42, {
      width: labelWidth,
      align: 'center',
      lineBreak: false,
    });
  }
}

function drawBoardPage(
  doc: PdfDoc,
  page: PageBox,
  pattern: Pattern,
  catalogue: BeadCatalogue,
  decoded: readonly Int16Array[],
  layout: BoardLayoutInfo,
  board: BoardTile,
): void {
  const contentWidth = page.width - 2 * MARGIN;
  let y = MARGIN;

  doc.font('Helvetica-Bold').fontSize(15).fillColor('#000000');
  doc.text(
    `Board ${board.label} — row ${board.row}, column ${board.column} of ${layout.across} × ${layout.down}`,
    MARGIN,
    y,
    { width: contentWidth, lineBreak: false },
  );
  y += 20;
  doc.font('Helvetica').fontSize(9).fillColor('#333333');
  doc.text(
    `${pattern.name} · ${catalogue.line}, ${boardSizeText(catalogue, layout.boardPegs)} · ` +
      `design columns ${board.x + 1}–${board.x + board.width}, rows ${board.y + 1}–${board.y + board.height}`,
    MARGIN,
    y,
    { width: contentWidth, lineBreak: false, ellipsis: true },
  );
  y += 18;

  const counts = countBoardBeads(decoded, board, pattern.palette.length);
  const entries = keyEntriesFor(pattern, counts);
  const keyRows = Math.ceil(entries.length / keyColumns(contentWidth));
  const keyHeight = 18 + keyRows * 12;

  let pitch = mmToPoints(catalogue.beadSizeMm);
  let boardSize = layout.boardPegs * pitch;
  const bottom = page.height - MARGIN - FOOTER_HEIGHT;
  const maxBoardHeight = bottom - y - 14 - Math.min(keyHeight, 120);
  let shrunk = false;
  if (boardSize > contentWidth || boardSize > maxBoardHeight) {
    // A custom board bigger than the paper can't be printed at real size.
    // Draw it scaled down and say so plainly rather than silently.
    const fit = Math.min(contentWidth, maxBoardHeight) / boardSize;
    pitch *= fit;
    boardSize *= fit;
    shrunk = true;
  }

  if (shrunk) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#b00020');
    doc.text(
      `This board is larger than the paper, so it is drawn at ${Math.round((pitch / mmToPoints(catalogue.beadSizeMm)) * 100)}% — NOT real size.`,
      MARGIN,
      y - 4,
      { width: contentWidth, lineBreak: false },
    );
    y += 10;
  }

  // Centre the board horizontally, and in the space left over above the key.
  const spare = Math.max(0, bottom - y - boardSize - 14 - keyHeight);
  const boardX = (page.width - boardSize) / 2;
  const boardY = y + Math.min(spare / 2, 24);
  drawBoardPegs(doc, pattern, decoded, board, boardX, boardY, pitch, layout.boardPegs);

  y = boardY + boardSize + 14;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#000000');
  const beadsOnBoard = counts.reduce((sum, n) => sum + n, 0);
  doc.text(`Colours on this board — ${formatCount(beadsOnBoard)} beads`, MARGIN, y, {
    lineBreak: false,
  });
  y += 16;
  drawColourKey(doc, entries, MARGIN, y, contentWidth, bottom - y);
}

/** One board at the given pitch: an outline at the board edge, beads and empty pegs inside the design. */
function drawBoardPegs(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: readonly Int16Array[],
  board: BoardTile,
  boardX: number,
  boardY: number,
  pitch: number,
  boardPegs: number,
): void {
  const boardSize = boardPegs * pitch;
  doc.save();
  doc.lineWidth(0.5).strokeColor('#808080').rect(boardX, boardY, boardSize, boardSize).stroke();
  doc.restore();

  const beadRadius = pitch * 0.46;
  const pegRadius = Math.max(0.5, pitch * 0.09);
  const glyphSize = pitch * 0.55;
  doc.font('Helvetica-Bold').fontSize(glyphSize);
  for (let row = 0; row < board.height; row++) {
    const cells = decoded[board.y + row];
    for (let col = 0; col < board.width; col++) {
      const cx = boardX + (col + 0.5) * pitch;
      const cy = boardY + (row + 0.5) * pitch;
      const index = cells ? cells[board.x + col] : -1;
      const entry = index >= 0 ? pattern.palette[index] : undefined;
      if (!entry) {
        doc.circle(cx, cy, pegRadius).fill('#c4c4c4');
        continue;
      }
      // A thin grey edge keeps white and pale beads visible on white paper.
      doc.save();
      doc.lineWidth(0.3).circle(cx, cy, beadRadius).fillAndStroke(entry.color.hex, '#7a7a7a');
      doc.restore();
      doc
        .fillColor(contrastTextColor(entry.color.rgb))
        .text(beadGlyph(entry, index), cx - pitch / 2, cy - glyphSize * 0.36, {
          width: pitch,
          align: 'center',
          lineBreak: false,
        });
    }
  }
}

interface KeyEntry {
  index: number;
  entry: PaletteEntry;
  count: number;
}

/** Colours with at least one bead, in palette order. */
function keyEntriesFor(pattern: Pattern, counts: number[]): KeyEntry[] {
  return pattern.palette
    .map((entry, index) => ({ index, entry, count: counts[index] ?? 0 }))
    .filter((row) => row.count > 0);
}

const KEY_COLUMN_WIDTH = 172;

function keyColumns(width: number): number {
  return Math.max(1, Math.floor(width / KEY_COLUMN_WIDTH));
}

/**
 * Colour key in columns, filled top to bottom: bead swatch with its glyph,
 * the colour's catalogue name and its count. Rows shrink to fit `maxHeight`.
 */
function drawColourKey(
  doc: PdfDoc,
  entries: KeyEntry[],
  x: number,
  y: number,
  width: number,
  maxHeight: number,
): void {
  if (entries.length === 0) {
    doc.font('Helvetica').fontSize(9).fillColor('#666666');
    doc.text('No beads.', x, y, { lineBreak: false });
    return;
  }
  const columns = keyColumns(width);
  const columnWidth = width / columns;
  const rows = Math.ceil(entries.length / columns);
  const rowHeight = Math.max(6, Math.min(12, maxHeight / rows));
  const swatch = rowHeight * 0.8;
  const fontSize = Math.min(8.5, rowHeight * 0.72);

  entries.forEach(({ index, entry, count }, i) => {
    const column = Math.floor(i / rows);
    const row = i % rows;
    const left = x + column * columnWidth;
    const top = y + row * rowHeight;
    const cx = left + swatch / 2;
    const cy = top + rowHeight / 2;
    doc.save();
    doc
      .lineWidth(0.3)
      .circle(cx, cy, swatch / 2)
      .fillAndStroke(entry.color.hex, '#7a7a7a');
    doc.restore();
    const glyphSize = swatch * 0.62;
    doc
      .font('Helvetica-Bold')
      .fontSize(glyphSize)
      .fillColor(contrastTextColor(entry.color.rgb))
      .text(beadGlyph(entry, index), cx - swatch / 2, cy - glyphSize * 0.36, {
        width: swatch,
        align: 'center',
        lineBreak: false,
      });
    const countText = formatCount(count);
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#000000');
    const countWidth = doc.widthOfString(countText);
    const textY = cy - fontSize * 0.36;
    doc.text(countText, left + columnWidth - 8 - countWidth, textY, { lineBreak: false });
    doc.font('Helvetica').fontSize(fontSize);
    doc.text(catalogueLabel(entry.color), left + swatch + 4, textY, {
      width: columnWidth - swatch - countWidth - 18,
      lineBreak: false,
      ellipsis: true,
    });
  });
}

function drawFooter(doc: PdfDoc, page: PageBox, pageLabel: string): void {
  const y = page.height - MARGIN - 8;
  doc.font('Helvetica').fontSize(8).fillColor('#555555');
  doc.text(`${PRINT_AT_ACTUAL_SIZE}  ·  ${pageLabel}`, MARGIN, y, {
    width: page.width - 2 * MARGIN,
    align: 'right',
    lineBreak: false,
  });
}

function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
