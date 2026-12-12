import type PDFDocument from 'pdfkit';

import {
  craftProfile,
  cutSquareIn,
  cuttingInstruction,
  formatInches,
  formatYards,
  mosaicSettings,
  piecingOrder,
  piecingRowText,
  quiltCutting,
  quiltSquareFor,
  sheetMap,
  stripPiecingSavings,
  tileSheetsNeeded,
  tilesPerSheet,
  tilesPerSheetSide,
  tilesWithSpare,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { catalogueLabel } from '@hobbygrid/types';

type PdfDoc = InstanceType<typeof PDFDocument>;

/**
 * The page these craft pages are laid out on: the chart PDF's paper (A4 or
 * US Letter, #27). Set by drawCraftPages before it draws (drawing is
 * synchronous); US Letter until then.
 */
let MARGIN = 36;
let CONTENT_WIDTH = 612 - 2 * MARGIN;
/** pdfkit's standard fonts have ¼ ½ ¾ but no ⅛ ⅜ ⅝ ⅞, so yards are spelled out (3/8 yd). */
const PDF_YARDS = { ascii: true } as const;

/** How a colour is named in lists: "#1" like the chart cells, then its catalogue name. */
const colourName = (pattern: Pattern, index: number) =>
  `#${index + 1} ${catalogueLabel(pattern.palette[index].color)}`;

/**
 * The pages a craft adds after the legend (see `CraftProfile.chartPages`):
 * a sheet map for mosaics, a cutting list and the piecing order for pixel
 * quilts. Each starts on a new page.
 */
export function drawCraftPages(
  doc: PdfDoc,
  pattern: Pattern,
  decoded: Int16Array[],
  counts: number[],
  page: { width: number; margin: number; addPage: () => void } = {
    width: 612,
    margin: 36,
    addPage: () => doc.addPage({ size: 'LETTER', margin: 36 }),
  },
): void {
  MARGIN = page.margin;
  CONTENT_WIDTH = page.width - 2 * page.margin;
  for (const chartPage of craftProfile(pattern.type).chartPages ?? []) {
    page.addPage();
    if (chartPage === 'sheet-map') drawSheetMap(doc, pattern, decoded, counts);
    else if (chartPage === 'cutting-list') drawCuttingList(doc, pattern, counts);
    else drawPiecingOrder(doc, pattern, decoded);
  }
}

/** Every how many cells a mosaic chart draws a bold line: at each sheet's edge. */
export function chartBoldEvery(pattern: Pattern): number {
  return craftProfile(pattern.type).boardGuides === 'tile-sheet'
    ? tilesPerSheetSide(mosaicSettings(pattern.meta).tileSizeMm)
    : 10;
}

function heading(doc: PdfDoc, title: string, subtitle?: string): void {
  doc.fontSize(14).fillColor('#000000').text(title, MARGIN, MARGIN, { width: CONTENT_WIDTH });
  if (subtitle) {
    doc.moveDown(0.3).fontSize(9).fillColor('#444444').text(subtitle, { width: CONTENT_WIDTH });
  }
  doc.moveDown(0.8);
}

/**
 * The design shrunk onto one page with each sheet-sized section outlined and
 * labelled A1, A2 ..., then where each section sits and the tiles to buy.
 */
function drawSheetMap(doc: PdfDoc, pattern: Pattern, decoded: Int16Array[], counts: number[]) {
  const { tileSizeMm, groutMm } = mosaicSettings(pattern.meta);
  const side = tilesPerSheetSide(tileSizeMm);
  const map = sheetMap(pattern.width, pattern.height, side);
  heading(
    doc,
    'Sheet map',
    `${tileSizeMm} mm tiles, ${groutMm} mm grout. Sections of ${side} × ${side} tiles - one ` +
      `${tilesPerSheet(tileSizeMm)}-tile sheet each - labelled by row (A, B ...) and column (1, 2 ...). ` +
      'Lay or mount one section at a time.',
  );

  const top = doc.y;
  const maxHeight = 380;
  const cell = Math.min(14, CONTENT_WIDTH / pattern.width, maxHeight / pattern.height);
  const left = MARGIN + (CONTENT_WIDTH - cell * pattern.width) / 2;
  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      const entry = pattern.palette[decoded[y]?.[x] ?? -1];
      if (!entry) continue;
      doc.rect(left + x * cell, top + y * cell, cell, cell).fill(entry.color.hex);
    }
  }
  doc.lineWidth(1.5).strokeColor('#222222');
  for (const section of map.sections) {
    const x0 = left + (section.columns.from - 1) * cell;
    const y0 = top + (section.rows.from - 1) * cell;
    const w = (section.columns.to - section.columns.from + 1) * cell;
    const h = (section.rows.to - section.rows.from + 1) * cell;
    doc.rect(x0, y0, w, h).stroke();
    const labelSize = Math.max(6, Math.min(14, Math.min(w, h) / 3));
    doc.fontSize(labelSize);
    const labelWidth = doc.widthOfString(section.label) + 4;
    doc
      .rect(x0 + w / 2 - labelWidth / 2, y0 + h / 2 - labelSize / 2 - 1, labelWidth, labelSize + 2)
      .fill('#ffffff');
    doc
      .fillColor('#000000')
      .text(section.label, x0 + w / 2 - labelWidth / 2, y0 + h / 2 - labelSize / 2, {
        width: labelWidth,
        align: 'center',
        lineBreak: false,
      });
  }

  doc.x = MARGIN;
  doc.y = top + cell * pattern.height + 16;
  doc.fontSize(11).fillColor('#000000').text('Sections', MARGIN, doc.y);
  doc.moveDown(0.3).fontSize(9);
  for (const s of map.sections) {
    doc.text(
      `${s.label}: columns ${s.columns.from}-${s.columns.to}, rows ${s.rows.from}-${s.rows.to}`,
      { width: CONTENT_WIDTH },
    );
  }

  doc.moveDown(0.8).fontSize(11).text('Tiles to buy', { width: CONTENT_WIDTH });
  doc.moveDown(0.3).fontSize(9);
  pattern.palette.forEach((_, index) => {
    const count = counts[index] ?? 0;
    if (count <= 0) return;
    const sheets = tileSheetsNeeded(count, tileSizeMm);
    doc.text(
      `${colourName(pattern, index)}: ${count} tiles, ${tilesWithSpare(count)} with 10% spare ` +
        `= ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`,
      { width: CONTENT_WIDTH },
    );
  });
  noteDmcReference(doc, pattern);
}

/** Per colour: squares, strips cut across the width of fabric, and yardage. */
function drawCuttingList(doc: PdfDoc, pattern: Pattern, counts: number[]): void {
  const finished = quiltSquareFor(pattern.meta);
  const cut = cutSquareIn(finished);
  heading(
    doc,
    'Cutting list',
    `${formatInches(finished)}" finished squares, cut ${formatInches(cut)}" (¼" seam allowance ` +
      `each side). Strips are cut across a 42" usable width of fabric (WOF); fabric is rounded ` +
      'up to the next 1/8 yard.',
  );
  doc.fontSize(9).fillColor('#000000');
  let totalYards = 0;
  pattern.palette.forEach((_, index) => {
    const count = counts[index] ?? 0;
    if (count <= 0) return;
    const cutting = quiltCutting(count, finished);
    totalYards += cutting.yards;
    doc.text(
      `${cuttingInstruction(colourName(pattern, index), cutting)} - buy ${formatYards(cutting.yards, PDF_YARDS)}`,
      { width: CONTENT_WIDTH },
    );
    doc.moveDown(0.2);
  });
  doc
    .moveDown(0.6)
    .fontSize(10)
    .text(`Fabric in all: ${formatYards(totalYards, PDF_YARDS)}`, {
      width: CONTENT_WIDTH,
    });
  noteDmcReference(doc, pattern);
}

/** Each row's colours left to right, then a strip-piecing hint. */
function drawPiecingOrder(doc: PdfDoc, pattern: Pattern, decoded: Int16Array[]): void {
  const finished = quiltSquareFor(pattern.meta);
  heading(
    doc,
    'Piecing order',
    'Sew each row left to right in this order ("#1 ×3" = three #1 squares side by side), press, ' +
      'then sew the rows together from the top.',
  );
  const rows = piecingOrder(decoded, pattern.width, pattern.height);
  doc.fontSize(8.5).fillColor('#000000');
  rows.forEach((runs, i) => {
    doc.text(
      piecingRowText(i + 1, runs, (index) => `#${index + 1}`),
      { width: CONTENT_WIDTH },
    );
  });
  const { runs, seamsSaved } = stripPiecingSavings(rows, finished);
  if (runs > 0) {
    doc
      .moveDown(0.8)
      .fontSize(9)
      .fillColor('#444444')
      .text(
        `Strip piecing: ${runs} runs of two or more same-colour squares can each be cut as one ` +
          `rectangle ${formatInches(cutSquareIn(finished))}" tall and (squares × ${formatInches(finished)}" + ½") ` +
          `long, up to the 42" width of fabric, instead of separate squares, saving ${seamsSaved} seams.`,
        { width: CONTENT_WIDTH },
      );
  }
}

function noteDmcReference(doc: PdfDoc, pattern: Pattern): void {
  const note = craftProfile(pattern.type).paletteNote;
  if (!note) return;
  doc.moveDown(0.8).fontSize(8).fillColor('#666666').text(note, { width: CONTENT_WIDTH });
}
