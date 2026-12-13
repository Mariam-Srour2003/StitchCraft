import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import PDFDocument from 'pdfkit';

import {
  c2cRowStarts,
  cellAspectFor,
  colorLetter,
  craftBoard,
  craftLattice,
  craftProfile,
  craftStitch,
  DEFAULT_BEAD_CATALOGUE_ID,
  estimateMaterial,
  findBeadCatalogue,
  finishedSizeCm,
  storedGauge,
  writtenInstructions,
  wordChartLayoutFor,
} from '@hobbygrid/color';
import type { CellLattice, Pattern, PrintPaper, Rgb } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  beadLetter,
  decodeGrid,
  catalogueLabel,
  formatWordChartRow,
  hasLatticeOutline,
  isOddCountPeyote,
  isOffsetLattice,
  latticeCellBox,
  latticeCellCentre,
  latticeCellCount,
  latticeExtent,
  latticeGuideLines,
  latticeHasCell,
  latticeOutlinePolygon,
  ODD_COUNT_TURNS,
  PART_SEGMENT,
  partialCountByIndex,
  peyoteIntro,
  wordChart,
  loomIntro,
} from '@hobbygrid/types';

import { chartBoldEvery, drawCraftPages } from './build-craft-pages';
import {
  type AxisSpan,
  type ChartPage,
  type ChartPagePlan,
  PAPER_SPECS,
  type PaperSpec,
  pageRangeLabel,
  planChartPages,
} from './chart-pages';
import { countPaletteUsage } from './count-palette-usage';

const CELL_PT = 12;
const RULER_LEFT = 16;
const RULER_TOP = 10;
const HEADER_HEIGHT = 46;
/** Columns/rows of the previous page repeated (in grey) at the start of the next. */
export const PAGE_OVERLAP = 2;

const MAP_MAX_WIDTH = 90;
const MAP_MAX_HEIGHT = 40;

/**
 * Corner-to-corner crochet (#50): each diagonal's row number goes in the
 * cell where that row starts, on a white tab along the cell's bottom. The
 * cell's symbol moves up into the space above, so both stay readable.
 */
export const ROW_NUMBER_TAB_SHARE = 0.36;

const OVERLAP_FILL = '#e3e3e3';
const OVERLAP_INK = '#8c8c8c';

/** DejaVu Sans: covers Latin text and every shape in the palette's symbol alphabet. */
const FONT_NAME = 'DejaVuSans';
const FONT_FILE = 'DejaVuSans.ttf';
// Bundled build: dist/main.js with the font copied to dist/assets (nest-cli.json
// assets). Tests and ts-node: this file's folder, two levels below src/assets.
const FONT_CANDIDATES = [
  join(__dirname, 'assets', 'fonts', FONT_FILE),
  join(__dirname, '..', '..', 'assets', 'fonts', FONT_FILE),
];

let fontData: Buffer | null = null;

function chartFont(): Buffer {
  if (fontData) return fontData;
  const path = FONT_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`Chart font ${FONT_FILE} not found (looked in ${FONT_CANDIDATES})`);
  fontData = readFileSync(path);
  return fontData;
}

export interface ChartPdfOptions {
  /** Defaults to A4. */
  paper?: PrintPaper;
}

/**
 * A chart cell's width and height in points. The shorter side is CELL_PT;
 * with a cell aspect (width / height) other than 1 - knit stitches from the
 * pattern's gauge (#39) - the other side grows, so the chart has the
 * finished piece's proportions. Square crafts keep CELL_PT x CELL_PT.
 */
export function chartCellSize(cellAspect = 1): { cellWidth: number; cellHeight: number } {
  const aspect = Number.isFinite(cellAspect) && cellAspect > 0 ? cellAspect : 1;
  return aspect >= 1
    ? { cellWidth: CELL_PT * aspect, cellHeight: CELL_PT }
    : { cellWidth: CELL_PT, cellHeight: CELL_PT / aspect };
}

/** Cells that fit on one chart page of the given paper (cells of the given aspect). */
export function chartCellsPerPage(
  paper: PrintPaper,
  cellAspect = 1,
): { across: number; down: number } {
  const spec = PAPER_SPECS[paper];
  const { cellWidth, cellHeight } = chartCellSize(cellAspect);
  return {
    across: Math.floor((spec.width - 2 * spec.margin - RULER_LEFT) / cellWidth),
    down: Math.floor((spec.height - 2 * spec.margin - HEADER_HEIGHT - RULER_TOP) / cellHeight),
  };
}

/**
 * The chart pages' geometry for a pattern on the given paper: cells shaped
 * by the craft's cell aspect (the pattern's gauge for knitting, square
 * otherwise), and how many pages across and down that takes.
 */
export function chartPdfLayout(
  pattern: Pattern,
  paper: PrintPaper = 'a4',
): {
  cellWidth: number;
  cellHeight: number;
  cellsPerPageX: number;
  cellsPerPageY: number;
  originX: number;
  originY: number;
  tilesX: number;
  tilesY: number;
  totalTiles: number;
} {
  const spec = PAPER_SPECS[paper];
  const aspect = cellAspectFor(pattern.type, pattern.meta);
  const { cellWidth, cellHeight } = chartCellSize(aspect);
  const { across, down } = chartCellsPerPage(paper, aspect);
  const plan = planChartPages(pattern.width, pattern.height, across, down, PAGE_OVERLAP);
  const tilesX = new Set(plan.pages.map((p) => p.columns.start)).size;
  const tilesY = new Set(plan.pages.map((p) => p.rows.start)).size;
  return {
    cellWidth,
    cellHeight,
    cellsPerPageX: across,
    cellsPerPageY: down,
    originX: spec.margin + RULER_LEFT,
    originY: spec.margin + HEADER_HEIGHT + RULER_TOP,
    tilesX,
    tilesY,
    totalTiles: plan.pages.length,
  };
}

type PdfDoc = InstanceType<typeof PDFDocument>;

interface FontkitFont {
  hasGlyphForCodePoint(codePoint: number): boolean;
}

/** Whether the document's current (embedded) font has a glyph for every character of `text`. */
function fontCovers(doc: PdfDoc, text: string): boolean {
  const font = (doc as unknown as { _font?: { font?: FontkitFont } })._font?.font;
  if (!font) return false;
  return Array.from(text).every((char) => font.hasGlyphForCodePoint(char.codePointAt(0) ?? 0));
}

/** Symbols the chart font can't draw; a chart prints these as palette numbers instead. */
export function symbolsMissingFromChartFont(symbols: readonly string[]): string[] {
  const doc = new PDFDocument({ autoFirstPage: false });
  doc.registerFont(FONT_NAME, chartFont());
  doc.font(FONT_NAME);
  return symbols.filter((symbol) => !fontCovers(doc, symbol));
}

/**
 * Tiled, printable PDF chart on A4 or US Letter: one page per tile (grid +
 * row/col rulers, bold every 10 like the editor), then a colour key and
 * materials page, then any pages the craft adds (#40: a sheet map for
 * mosaics; cutting list and piecing order for pixel quilts). Bold lines fall
 * every 10 cells, or at each tile sheet's edge for mosaics. Each cell shows its palette symbol, drawn with an
 * embedded DejaVu Sans (pdfkit subsets it, so only the glyphs used are
 * stored), in black or white over the thread colour - the symbol carries the
 * meaning, so the chart still reads when printed in black and white. A
 * symbol the font can't draw falls back to the palette number.
 *
 * When a chart spans several pages, each page repeats the last
 * {@link PAGE_OVERLAP} columns/rows of its neighbour in grey, is labelled
 * with the column/row range it adds, and has a small page map.
 *
 * Not optimized for very large patterns: each cell is its own vector+text
 * object (no run-length merging of same-colour neighbours), so a 200x200
 * pattern produces a large multi-page file.
 */
export async function buildChartPdf(
  pattern: Pattern,
  options: ChartPdfOptions = {},
): Promise<Buffer> {
  const spec = PAPER_SPECS[options.paper ?? 'a4'];
  const decoded = decodeGrid(pattern.grid, pattern.width);
  const counts = countPaletteUsage(pattern);
  const font = chartFont();
  // pattern.meta carries both the bead stitch and a pegboard's shape (#42).
  const lattice = craftLattice(pattern.type, pattern.meta);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: spec.pdfkitSize,
      margin: spec.margin,
      bufferPages: true,
      autoFirstPage: false,
      info: { Title: `${pattern.name} - chart`, Creator: 'Hobbygrid' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont(FONT_NAME, font);
    const addPage = () => {
      doc.addPage({ size: spec.pdfkitSize, margin: spec.margin });
      doc.font(FONT_NAME);
    };
    addPage();
    const labels = pattern.palette.map((entry, index) =>
      fontCovers(doc, entry.symbol) ? entry.symbol : String(index + 1),
    );

    if (hasLatticeOutline(lattice)) {
      // Hexagon / round pegboard (#42): the whole board, at real size when
      // it fits, then the legend.
      drawPegboardPages(doc, spec, pattern, decoded, lattice, labels, addPage);
      addPage();
      drawLegendPage(doc, spec, pattern, counts, labels, addPage);
      doc.end();
      return;
    }

    if (isOffsetLattice(lattice)) {
      // Seed-bead weaving: staggered bead pages, the legend, then the word chart.
      drawBeadTilePages(doc, spec, pattern, decoded, lattice, addPage);
      addPage();
      drawLegendPage(doc, spec, pattern, counts, labels, addPage);
      addPage();
      drawWordChart(doc, spec, pattern, decoded, lattice);
      doc.end();
      return;
    }

    const cellAspect = cellAspectFor(pattern.type, pattern.meta);
    const { across, down } = chartCellsPerPage(options.paper ?? 'a4', cellAspect);
    const plan = planChartPages(pattern.width, pattern.height, across, down, PAGE_OVERLAP);
    plan.pages.forEach((page, index) => {
      if (index > 0) addPage();
      drawTilePage(doc, spec, pattern, decoded, labels, plan, page, index, cellAspect);
    });

    addPage();
    drawLegendPage(doc, spec, pattern, counts, labels, addPage);

    if (craftProfile(pattern.type).instructions) {
      addPage();
      drawRowInstructions(doc, spec, pattern, decoded, addPage);
    }

    drawCraftPages(doc, pattern, decoded, counts, {
      width: spec.width,
      margin: spec.margin,
      addPage,
    });

    doc.end();
  });
}

/** Cell-space rectangle: x/y in cells, relative to the page's first drawn cell. */
interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TileGeometry {
  page: ChartPage;
  originX: number;
  originY: number;
  /** Cell width and height in points (non-square for knitting, #39). */
  cw: number;
  ch: number;
}

function inOverlap(page: ChartPage, x: number, y: number): boolean {
  return x < page.columns.ownStart || y < page.rows.ownStart;
}

function drawTilePage(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  labels: string[],
  plan: ChartPagePlan,
  page: ChartPage,
  pageIndex: number,
  cellAspect = 1,
): void {
  const { columns, rows } = page;
  const margin = spec.margin;
  const originX = margin + RULER_LEFT;
  const originY = margin + HEADER_HEIGHT + RULER_TOP;
  const { cellWidth: cw, cellHeight: ch } = chartCellSize(cellAspect);
  const geometry: TileGeometry = { page, originX, originY, cw, ch };
  const multiPage = plan.pages.length > 1;

  const mapWidth = multiPage ? drawPageMap(doc, spec, plan, page) : 0;
  const textWidth = spec.width - 2 * margin - (mapWidth > 0 ? mapWidth + 10 : 0);
  doc
    .fontSize(11)
    .fillColor('#000000')
    .text(pattern.name, margin, margin, { width: textWidth, height: 14, ellipsis: true });
  doc
    .fontSize(9)
    .fillColor('#000000')
    .text(
      `${pageRangeLabel(page)}  ·  page ${pageIndex + 1} of ${plan.pages.length}  ·  ${spec.label}`,
      margin,
      margin + 16,
      { width: textWidth, lineBreak: false },
    );
  if (columns.ownStart > columns.start || rows.ownStart > rows.start) {
    doc
      .fontSize(7)
      .fillColor('#555555')
      .text(
        'Grey cells repeat the edge of the previous page, to help line the pages up.',
        margin,
        margin + 29,
        { width: textWidth, lineBreak: false },
      );
  }

  doc.fontSize(6).fillColor('#666666');
  for (let x = columns.start; x < columns.end; x++) {
    if ((x + 1) % 10 !== 0 && x !== columns.ownStart) continue;
    const px = originX + (x - columns.start) * cw;
    doc.text(String(x + 1), px - 4, originY - 8, {
      width: cw + 8,
      align: 'center',
      lineBreak: false,
    });
  }
  for (let y = rows.start; y < rows.end; y++) {
    if ((y + 1) % 10 !== 0 && y !== rows.ownStart) continue;
    const py = originY + (y - rows.start) * ch;
    doc.text(String(y + 1), margin - 4, py + (ch - 6) / 2, {
      width: RULER_LEFT + 1,
      align: 'right',
      lineBreak: false,
    });
  }

  // Filet charts (#38) show filled blocks solid and open mesh as a small
  // square, whatever the thread colour (usually white, which wouldn't show).
  const mesh = craftProfile(pattern.type).view.read === 'filet';
  const rowStarts = c2cRowStartsOnPage(pattern, page);
  for (let y = rows.start; y < rows.end; y++) {
    for (let x = columns.start; x < columns.end; x++) {
      const paletteIndex = decoded[y][x];
      const entry = pattern.palette[paletteIndex];
      const repeated = inOverlap(page, x, y);
      const px = originX + (x - columns.start) * cw;
      const py = originY + (y - rows.start) * ch;
      if (mesh) {
        if (paletteIndex >= 0) {
          doc.rect(px, py, cw, ch).fill(repeated ? OVERLAP_INK : '#2b2622');
        } else {
          doc
            .lineWidth(0.4)
            .rect(px + cw * 0.3, py + ch * 0.3, cw * 0.4, ch * 0.4)
            .stroke('#8a8178');
        }
        continue;
      }
      if (paletteIndex < 0 || !entry) continue;

      doc.rect(px, py, cw, ch).fill(repeated ? OVERLAP_FILL : entry.color.hex);
      const ink = repeated ? OVERLAP_INK : symbolInk(entry.color.rgb);
      const rowNumber = rowStarts.get(y * pattern.width + x);
      if (rowNumber !== undefined) {
        drawRowStartCell(doc, labels[paletteIndex], rowNumber, px, py, cw, ch, ink);
        continue;
      }
      // The symbol sits in a square on the cell's shorter side, centred.
      const s = Math.min(cw, ch);
      drawSymbol(doc, labels[paletteIndex], px + (cw - s) / 2, py + (ch - s) / 2, s, ink);
    }
  }

  const boldEvery = chartBoldEvery(pattern);
  const tileWidthPt = (columns.end - columns.start) * cw;
  const tileHeightPt = (rows.end - rows.start) * ch;
  drawPartialStitches(doc, pattern, geometry);
  drawBackstitches(doc, pattern, geometry);
  for (let x = columns.start; x <= columns.end; x++) {
    const bold = x % boldEvery === 0;
    const px = originX + (x - columns.start) * cw;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#808080' : '#c4c4c4')
      .moveTo(px, originY)
      .lineTo(px, originY + tileHeightPt)
      .stroke();
  }
  for (let y = rows.start; y <= rows.end; y++) {
    const bold = y % boldEvery === 0;
    const py = originY + (y - rows.start) * ch;
    doc
      .lineWidth(bold ? 0.75 : 0.25)
      .strokeColor(bold ? '#808080' : '#c4c4c4')
      .moveTo(originX, py)
      .lineTo(originX + tileWidthPt, py)
      .stroke();
  }

  // Where the new part of the page starts: a dashed rule along the overlap.
  doc.save().lineWidth(1).strokeColor('#333333').dash(3, { space: 2 });
  if (columns.ownStart > columns.start) {
    const px = originX + (columns.ownStart - columns.start) * cw;
    doc
      .moveTo(px, originY)
      .lineTo(px, originY + tileHeightPt)
      .stroke();
  }
  if (rows.ownStart > rows.start) {
    const py = originY + (rows.ownStart - rows.start) * ch;
    doc
      .moveTo(originX, py)
      .lineTo(originX + tileWidthPt, py)
      .stroke();
  }
  doc.undash().restore();
}

/**
 * Black or white for a symbol over `rgb`. Switches to black earlier than the
 * editor's `contrastTextColor` (luma 0.5 rather than 0.6): mid-tone threads
 * print as mid grey on a black-and-white printer, where black reads better.
 */
export function symbolInk(rgb: Rgb): '#000000' | '#ffffff' {
  const luma = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luma > 0.5 ? '#000000' : '#ffffff';
}

/**
 * C2C row starts on this page, keyed by y * width + x (the web viewer's
 * overlay places them the same way, #38). Empty for other crafts.
 */
export function c2cRowStartsOnPage(pattern: Pattern, page: ChartPage): Map<number, number> {
  const starts = new Map<number, number>();
  if (craftProfile(pattern.type).instructions?.layout !== 'diagonals') return starts;
  const { columns, rows } = page;
  for (const start of c2cRowStarts(pattern.width, pattern.height)) {
    if (start.x < columns.start || start.x >= columns.end) continue;
    if (start.y < rows.start || start.y >= rows.end) continue;
    starts.set(start.y * pattern.width + start.x, start.row);
  }
  return starts;
}

/** A row-start cell: the symbol in the upper part, the row number on a white tab below. */
function drawRowStartCell(
  doc: PdfDoc,
  label: string,
  rowNumber: number,
  px: number,
  py: number,
  cw: number,
  ch: number,
  ink: string,
): void {
  const tab = ch * ROW_NUMBER_TAB_SHARE;
  const s = Math.min(cw, ch - tab);
  drawSymbol(doc, label, px + (cw - s) / 2, py, s, ink);
  const text = String(rowNumber);
  const fontSize = tab * 0.85;
  doc.fontSize(fontSize);
  const width = Math.min(cw - 0.6, doc.widthOfString(text) + 1.4);
  doc.roundedRect(px + (cw - width) / 2, py + ch - tab, width, tab - 0.3, 0.8).fill('#ffffff');
  doc
    .fillColor('#1f1b17')
    .text(text, px, py + ch - tab + (tab - 0.729 * fontSize) / 2 - 0.2 * fontSize, {
      width: cw,
      align: 'center',
      lineBreak: false,
    });
}

/** Draws `label` centred in a `size` square; two-glyph symbols get a smaller size. */
function drawSymbol(
  doc: PdfDoc,
  label: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  const glyphs = Array.from(label).length;
  const fontSize = glyphs <= 1 ? size * 0.7 : glyphs === 2 ? size * 0.5 : size * 0.42;
  // DejaVu Sans: ascender 0.928 em, cap height 0.729 em. Centre the cap height.
  const top = y + size / 2 + (0.729 * fontSize) / 2 - 0.928 * fontSize;
  doc
    .fontSize(fontSize)
    .fillColor(color)
    .text(label, x, top, { width: size, align: 'center', lineBreak: false });
}

/**
 * A small grid of the chart's pages in the header's top-right corner, with
 * this page filled in. Returns the map's width (0 when nothing was drawn).
 */
function drawPageMap(doc: PdfDoc, spec: PaperSpec, plan: ChartPagePlan, page: ChartPage): number {
  const cell = Math.min(MAP_MAX_WIDTH / plan.across, MAP_MAX_HEIGHT / plan.down, 12);
  const width = cell * plan.across;
  const left = spec.width - spec.margin - width;
  const top = spec.margin;
  doc.save();
  for (let row = 0; row < plan.down; row++) {
    for (let column = 0; column < plan.across; column++) {
      const current = row === page.row && column === page.column;
      doc
        .lineWidth(0.5)
        .rect(left + column * cell, top + row * cell, cell, cell)
        .fillAndStroke(current ? '#333333' : '#ffffff', '#666666');
    }
  }
  doc.restore();
  return width;
}

/** Half and quarter stitches on this page: a thick stroke in the thread colour, edged darker. */
function drawPartialStitches(doc: PdfDoc, pattern: Pattern, geometry: TileGeometry): void {
  const { page, originX, originY, cw, ch } = geometry;
  const { columns, rows } = page;
  const stitches = (pattern.meta.partialStitches ?? []).filter(
    (s) => s.x >= columns.start && s.x < columns.end && s.y >= rows.start && s.y < rows.end,
  );
  if (stitches.length === 0) return;
  doc.save();
  doc.lineCap('round');
  for (const pass of ['edge', 'colour'] as const) {
    for (const stitch of stitches) {
      const entry = pattern.palette[stitch.paletteIndex];
      if (!entry) continue;
      const repeated = inOverlap(page, stitch.x, stitch.y);
      const [fx1, fy1, fx2, fy2] = PART_SEGMENT[stitch.part];
      const x = originX + (stitch.x - columns.start) * cw;
      const y = originY + (stitch.y - rows.start) * ch;
      const colour = repeated ? OVERLAP_INK : entry.color.hex;
      doc
        .lineWidth(pass === 'edge' ? 3.6 : 2.6)
        .strokeColor(pass === 'edge' ? (repeated ? '#6e6e6e' : '#3a3530') : colour)
        .moveTo(x + fx1 * cw, y + fy1 * ch)
        .lineTo(x + fx2 * cw, y + fy2 * ch)
        .stroke();
    }
  }
  doc.restore();
}

function spanRegion(columns: AxisSpan, rows: AxisSpan): Region {
  return { x0: columns.start, y0: rows.start, x1: columns.end, y1: rows.end };
}

/**
 * Backstitch lines for one page, clipped to it: a line crossing a page edge
 * shows on both pages, cut at the border, like on a printed chart. The part
 * inside the repeated (overlap) strip is drawn in grey.
 */
function drawBackstitches(doc: PdfDoc, pattern: Pattern, geometry: TileGeometry): void {
  const { page, originX, originY, cw, ch } = geometry;
  const lines = pattern.meta.backstitches ?? [];
  if (lines.length === 0) return;

  const { columns, rows } = page;
  const all = spanRegion(columns, rows);
  const own: Region = { x0: columns.ownStart, y0: rows.ownStart, x1: columns.end, y1: rows.end };
  const toPt = (region: Region) => ({
    x: originX + (region.x0 - columns.start) * cw,
    y: originY + (region.y0 - rows.start) * ch,
    w: (region.x1 - region.x0) * cw,
    h: (region.y1 - region.y0) * ch,
  });
  const visible = lines.filter(
    (line) =>
      pattern.palette[line.paletteIndex] &&
      !(
        Math.max(line.x1, line.x2) < all.x0 ||
        Math.min(line.x1, line.x2) > all.x1 ||
        Math.max(line.y1, line.y2) < all.y0 ||
        Math.min(line.y1, line.y2) > all.y1
      ),
  );
  if (visible.length === 0) return;

  const stroke = (grey: boolean) => {
    doc.lineCap('round').lineWidth(1.6);
    for (const line of visible) {
      doc
        .strokeColor(grey ? OVERLAP_INK : pattern.palette[line.paletteIndex].color.hex)
        .moveTo(originX + (line.x1 - columns.start) * cw, originY + (line.y1 - rows.start) * ch)
        .lineTo(originX + (line.x2 - columns.start) * cw, originY + (line.y2 - rows.start) * ch)
        .stroke();
    }
  };

  const ownPt = toPt(own);
  doc.save();
  doc.rect(ownPt.x, ownPt.y, ownPt.w, ownPt.h).clip();
  stroke(false);
  doc.restore();

  if (columns.ownStart > columns.start || rows.ownStart > rows.start) {
    const allPt = toPt(all);
    doc.save();
    // Whole page minus the new part, i.e. the L-shaped repeated strip.
    doc
      .rect(allPt.x, allPt.y, allPt.w, allPt.h)
      .rect(ownPt.x, ownPt.y, ownPt.w, ownPt.h)
      .clip('even-odd');
    stroke(true);
    doc.restore();
  }
}

function drawLegendPage(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  counts: number[],
  labels: string[],
  addPage: () => void,
): void {
  const margin = spec.margin;
  const bottom = spec.height - margin - 16;
  doc.fontSize(14).fillColor('#000000').text('Colour key & materials', margin, margin);
  doc
    .fontSize(8)
    .fillColor('#555555')
    .text(
      'Each chart cell shows its thread’s symbol, so the chart can be printed in black and white.',
      margin,
      margin + 20,
    );

  let cursorY = margin + 40;
  // Knitting with a saved gauge (#39): the finished size, and that the cells have its shape.
  const sizeNote = finishedSizeNote(pattern);
  if (sizeNote) {
    doc
      .fontSize(9)
      .fillColor('#444444')
      .text(sizeNote, margin, cursorY, { width: spec.width - 2 * margin });
    cursorY = doc.y + 12;
  }
  const newPageIfFull = () => {
    if (cursorY > bottom) {
      addPage();
      cursorY = margin;
    }
  };

  pattern.palette.forEach((entry, index) => {
    newPageIfFull();
    // Colour swatch with the symbol as it appears on the chart, then the
    // symbol alone in black on white, as it reads on a black-and-white print.
    doc.rect(margin, cursorY, 14, 14).fill(entry.color.hex);
    drawSymbol(doc, labels[index], margin, cursorY, 14, symbolInk(entry.color.rgb));
    doc
      .lineWidth(0.5)
      .rect(margin + 18, cursorY, 14, 14)
      .stroke('#999999');
    drawSymbol(doc, labels[index], margin + 18, cursorY, 14, '#000000');
    const count = counts[index];
    // Seed beads are bought by weight: say how many grams (spares included).
    const estimate = estimateMaterial(pattern.type, count);
    const grams = estimate?.unit === 'gram' ? `   ·   about ${estimate.quantity} g` : '';
    doc
      .fontSize(9)
      .fillColor('#000000')
      .text(`#${index + 1}`, margin + 38, cursorY + 3, { lineBreak: false })
      .text(
        `${catalogueLabel(entry.color)}   ·   ${count} ${count === 1 ? 'stitch' : 'stitches'}${grams}`,
        margin + 64,
        cursorY + 3,
        { lineBreak: false },
      );
    cursorY += 18;
  });

  const partialCounts = partialCountByIndex(pattern.meta.partialStitches, pattern.palette.length);
  if (partialCounts.some((count) => count > 0)) {
    cursorY += 12;
    newPageIfFull();
    doc.fontSize(11).fillColor('#000000').text('Half and quarter stitches', margin, cursorY);
    cursorY += 18;
    partialCounts.forEach((count, index) => {
      if (count <= 0) return;
      newPageIfFull();
      doc
        .fontSize(9)
        .fillColor('#000000')
        .text(
          `#${index + 1}  ${labels[index]}   ${count} partial ${count === 1 ? 'stitch' : 'stitches'}`,
          margin + 20,
          cursorY + 2,
          { lineBreak: false },
        );
      cursorY += 18;
    });
  }

  const lengths = backstitchLengthByIndex(pattern.meta.backstitches, pattern.palette.length);
  if (lengths.some((length) => length > 0)) {
    cursorY += 12;
    newPageIfFull();
    doc.fontSize(11).fillColor('#000000').text('Backstitch', margin, cursorY);
    cursorY += 18;
    lengths.forEach((length, index) => {
      if (length <= 0) return;
      newPageIfFull();
      const entry = pattern.palette[index];
      doc.rect(margin, cursorY + 6, 14, 2).fill(entry.color.hex);
      doc
        .fontSize(9)
        .fillColor('#000000')
        .text(
          `#${index + 1}  ${labels[index]}   ${Math.round(length)} cells of line`,
          margin + 20,
          cursorY + 2,
          { lineBreak: false },
        );
      cursorY += 18;
    });
  }
}

/**
 * Knitting and crochet: the chart written out in words, laid out as the
 * craft's profile says (rows, C2C diagonals or filet mesh), flat or in the
 * round as the pattern says, with a key from the letters to the colours.
 */
function drawRowInstructions(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  addPage: () => void,
): void {
  const written = writtenInstructions(pattern.type, decoded, pattern.meta.knitMethod ?? 'flat');
  if (!written) return;
  const margin = spec.margin;
  const textWidth = spec.width - 2 * margin;
  const bottom = spec.height - margin;

  doc.fontSize(14).fillColor('#000000').text(pdfText(written.title), margin, margin);
  doc
    .fontSize(9)
    .fillColor('#444444')
    .text(pdfText(written.notes.join(' ')), margin, margin + 22, { width: textWidth });
  let cursorY = doc.y + 10;

  doc.fontSize(9);
  if (written.colorKey) {
    const used = new Set(written.lines.flatMap((line) => line.colors));
    for (const entry of pattern.palette) {
      if (!used.has(entry.index)) continue;
      if (cursorY > bottom - 16) {
        addPage();
        cursorY = margin;
      }
      doc.rect(margin, cursorY, 10, 10).fill(entry.color.hex);
      doc
        .fillColor('#000000')
        .text(
          `${colorLetter(entry.index)} = #${entry.index + 1}  ${catalogueLabel(entry.color)}`,
          margin + 16,
          cursorY + 1,
        );
      cursorY += 14;
    }
  } else if (pattern.palette[0]) {
    doc
      .fillColor('#000000')
      .text(`Thread: ${catalogueLabel(pattern.palette[0].color)}`, margin, cursorY);
    cursorY += 14;
  }
  cursorY += 8;

  for (const line of written.lines) {
    const text = pdfText(line.text);
    const height = doc.heightOfString(text, { width: textWidth });
    if (cursorY + height > bottom) {
      addPage();
      cursorY = margin;
    }
    doc.fillColor('#000000').text(text, margin, cursorY, { width: textWidth });
    cursorY += height + 3;
  }
}

/**
 * Seed-bead weaving (#37): tiled pages of beads on their staggered lattice,
 * laid out on the chosen paper. Draws on the current page first and adds
 * pages for the rest.
 */
function drawBeadTilePages(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  addPage: () => void,
): void {
  const beadW = CELL_PT;
  const beadH = CELL_PT * lattice.cellAspect;
  const chartWidth = spec.width - 2 * spec.margin - RULER_LEFT;
  const chartHeight = spec.height - 2 * spec.margin - HEADER_HEIGHT - RULER_TOP;
  // Leave half a bead for the stagger along the offset direction.
  const perTileX = Math.max(
    1,
    Math.floor((chartWidth - (lattice.offset === 'rows' ? beadW / 2 : 0)) / beadW),
  );
  const perTileY = Math.max(
    1,
    Math.floor((chartHeight - (lattice.offset === 'columns' ? beadH / 2 : 0)) / beadH),
  );
  const tilesX = Math.max(1, Math.ceil(pattern.width / perTileX));
  const tilesY = Math.max(1, Math.ceil(pattern.height / perTileY));
  let pageIndex = 0;
  for (let tileY = 0; tileY < tilesY; tileY++) {
    for (let tileX = 0; tileX < tilesX; tileX++) {
      if (pageIndex > 0) addPage();
      pageIndex++;
      drawBeadTilePage(doc, spec, pattern, decoded, lattice, {
        startX: tileX * perTileX,
        startY: tileY * perTileY,
        endX: Math.min(pattern.width, (tileX + 1) * perTileX),
        endY: Math.min(pattern.height, (tileY + 1) * perTileY),
        pageLabel: `page ${pageIndex} of ${tilesX * tilesY}`,
      });
    }
  }
}

interface BeadTile {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pageLabel: string;
}

function drawBeadTilePage(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  tile: BeadTile,
): void {
  const { startX, startY, endX, endY, pageLabel } = tile;
  const margin = spec.margin;
  const originX = margin + RULER_LEFT;
  const originY = margin + HEADER_HEIGHT + RULER_TOP;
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
      margin,
      margin,
      { width: spec.width - 2 * margin },
    );

  doc.fontSize(6).fillColor('#666666');
  for (let x = startX; x < endX; x++) {
    if ((x + 1) % 10 !== 0 && x !== startX) continue;
    const box = latticeCellBox(lattice, x, startY);
    doc.text(String(x + 1), toX(box.left), originY - 9, { width: CELL_PT, align: 'center' });
  }
  for (let y = startY; y < endY; y++) {
    if ((y + 1) % 10 !== 0 && y !== startY) continue;
    doc.text(String(y + 1), margin, toY(y * a) + (a * CELL_PT) / 2 - 3, {
      width: RULER_LEFT - 3,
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
        .fillColor(symbolInk(entry.color.rgb))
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
 * pegboard. The caller adds the legend.
 */
function drawPegboardPages(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  labels: string[],
  addPage: () => void,
): void {
  const extent = latticeExtent(lattice, pattern.width, pattern.height);
  const chartWidth = spec.width - 2 * spec.margin;
  const chartHeight = spec.height - 2 * spec.margin - HEADER_HEIGHT - RULER_TOP;
  const fitPitch = Math.min(chartWidth / extent.width, chartHeight / extent.height);
  const catalogue =
    findBeadCatalogue(pattern.meta.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  const beadSizeMm = catalogue?.beadSizeMm ?? 5;
  const realPitch = beadSizeMm * PT_PER_MM;
  const board = craftBoard(pattern.type, pattern.meta.boardShape);
  const pegs = latticeCellCount(lattice, pattern.width, pattern.height);
  const boardLabel = `${board?.label ?? ''} pegboard, ${pattern.width} pegs across, ${pegs} pegs`;

  drawPegboard(
    doc,
    spec,
    pattern,
    decoded,
    lattice,
    labels,
    Math.min(fitPitch, MAX_CHART_PITCH_PT),
    {
      title: `${pattern.name} - ${boardLabel}`,
      symbols: true,
    },
  );
  if (realPitch <= fitPitch) {
    addPage();
    drawPegboard(doc, spec, pattern, decoded, lattice, labels, realPitch, {
      title:
        `${pattern.name} - actual size (${beadSizeMm} mm pegs). Print at 100% ` +
        '("actual size", no scaling) and lay it under a clear pegboard.',
      symbols: realPitch >= 10,
    });
  }
}

/** Every peg of a shaped board, centred on the page at `pitch` points per peg, and its outline. */
function drawPegboard(
  doc: PdfDoc,
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
  labels: string[],
  pitch: number,
  options: { title: string; symbols: boolean },
): void {
  doc
    .fontSize(10)
    .fillColor('#000000')
    .text(options.title, spec.margin, spec.margin, { width: spec.width - 2 * spec.margin });
  const extent = latticeExtent(lattice, pattern.width, pattern.height);
  const originX = (spec.width - extent.width * pitch) / 2;
  const originY = spec.margin + HEADER_HEIGHT + RULER_TOP;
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
      if (options.symbols) {
        doc
          .fontSize(Math.min(7, pitch * 0.45))
          .fillColor(symbolInk(entry.color.rgb))
          .text(
            labels[paletteIndex] ?? String(paletteIndex + 1),
            cx - pitch / 2,
            cy - pitch * 0.18,
            {
              width: pitch,
              align: 'center',
              lineBreak: false,
            },
          );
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
  spec: PaperSpec,
  pattern: Pattern,
  decoded: Int16Array[],
  lattice: CellLattice,
): void {
  const layout = wordChartLayoutFor(pattern.type, pattern.meta);
  if (!layout || lattice.outline) return;
  const stitch = craftStitch(pattern.type, pattern.meta.beadStitch);
  const rows = wordChart(decoded, pattern.width, pattern.height, layout);
  const margin = spec.margin;
  const textWidth = spec.width - 2 * margin;

  doc
    .fontSize(14)
    .fillColor('#000000')
    .text(`Word chart - ${stitch?.label ?? 'bead weaving'}`, margin, margin);
  doc.moveDown(0.5).fontSize(9);
  doc.text(
    layout === 'columns'
      ? `${peyoteIntro(pattern.width, { ascii: true })} L-R means left to right.`
      : layout === 'loom'
        ? `${loomIntro(pattern.width)} L-R means left to right.`
        : 'Brick stitch, worked from the top of the chart: row 1 is the ladder row; each following ' +
          'row is worked back the other way. L-R means left to right.',
    { width: textWidth },
  );
  if (layout === 'columns' && isOddCountPeyote(pattern.width)) {
    for (const note of [ODD_COUNT_TURNS['figure-8'], ODD_COUNT_TURNS.modified]) {
      doc.moveDown(0.3).text(note, { width: textWidth });
    }
  }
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

/**
 * The chart font (DejaVu) has the arrows, but keep the C2C row directions
 * spelled out as pdfkit's standard fonts needed ("Row 5 (up-right, increase)").
 */
export function pdfText(text: string): string {
  return text.replace(/↗/g, 'up-right').replace(/↙/g, 'down-left');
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
