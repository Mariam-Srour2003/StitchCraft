import type { GroutColor, PatternMeta } from '@hobbygrid/types';

/**
 * Square-tile mosaics (glass or ceramic tesserae): sizes, grout, spare tiles,
 * sheets and the sheet map. One cell is one tile.
 *
 * Sources (checked December 2026):
 * - Tile sizes and sheets of ~30 cm: Hobby Island sells 10 mm vitreous glass
 *   as "a whole sheet of 841 tiles" (29 x 29) measuring 31 x 31 cm, and 20 mm
 *   as "a whole sheet of 225 tiles" (15 x 15) measuring 32.7 x 32.7 cm;
 *   Bisazza's 12 mm range (11.75 mm tiles) comes 529 to a 293 mm sheet
 *   (23 x 23); Artaic's vitreous glass spec sheet lists 3/4" (20 mm) tiles at
 *   225 and 1" (25 mm) tiles at 144 (12 x 12) per 11.81" (30 cm) sheet.
 * - Spare: "industry experts recommend ordering 10% more tile than your
 *   measurements indicate", covering cuts and breakage (CLE Tile).
 * - Grout: factory sheets are set with joints of about 1-1.6 mm (Bisazza,
 *   Artaic); tiles laid one by one for a picture usually get a slightly wider
 *   gap, so 2 mm is the default and the gap can be changed per pattern.
 */

/** Tile sides people choose between, in mm. */
export const MOSAIC_TILE_SIZES_MM: readonly number[] = [10, 12, 20, 25];
export const DEFAULT_TILE_SIZE_MM = 20;
export const DEFAULT_GROUT_MM = 2;
export const DEFAULT_GROUT_COLOR: GroutColor = 'grey';

/** How each grout colour is drawn. */
export const GROUT_COLOR_HEX: Readonly<Record<GroutColor, string>> = {
  white: '#f3f1ec',
  grey: '#9b9893',
  black: '#2b2927',
};

/** Spare tiles bought on top of the count, for cuts and breakage (10%). */
export const TILE_SPARE_FRACTION = 0.1;

/**
 * Tiles along one side of the usual ~30 cm mesh- or paper-mounted sheet, by
 * tile size: 29 x 29 of 10 mm, 23 x 23 of 12 mm, 15 x 15 of 20 mm and
 * 12 x 12 of 25 mm (see the sources above).
 */
export const TILES_PER_SHEET_SIDE: Readonly<Record<number, number>> = {
  10: 29,
  12: 23,
  20: 15,
  25: 12,
};

/** The nominal sheet side the table above is built on, in mm. */
export const TILE_SHEET_SIDE_MM = 300;

/** A mosaic pattern's tile size, grout gap and grout colour, with defaults filled in. */
export function mosaicSettings(meta: Pick<PatternMeta, 'tileSizeMm' | 'groutMm' | 'groutColor'>): {
  tileSizeMm: number;
  groutMm: number;
  groutColor: GroutColor;
} {
  return {
    tileSizeMm: meta.tileSizeMm && meta.tileSizeMm > 0 ? meta.tileSizeMm : DEFAULT_TILE_SIZE_MM,
    groutMm: meta.groutMm !== undefined && meta.groutMm >= 0 ? meta.groutMm : DEFAULT_GROUT_MM,
    groutColor: meta.groutColor ?? DEFAULT_GROUT_COLOR,
  };
}

/** Tiles along one side of a sheet of this tile size. */
export function tilesPerSheetSide(tileSizeMm: number): number {
  return (
    TILES_PER_SHEET_SIDE[tileSizeMm] ??
    Math.max(1, Math.round(TILE_SHEET_SIDE_MM / Math.max(1, tileSizeMm)))
  );
}

/** Tiles on one whole sheet. */
export function tilesPerSheet(tileSizeMm: number): number {
  return tilesPerSheetSide(tileSizeMm) ** 2;
}

/** Centre-to-centre distance between tiles: one tile plus one grout gap. */
export function tilePitchMm(tileSizeMm: number, groutMm: number): number {
  return tileSizeMm + Math.max(0, groutMm);
}

/** Finished size in mm: cells x (tile + grout). */
export function mosaicFinishedSizeMm(
  width: number,
  height: number,
  tileSizeMm: number,
  groutMm: number,
): { width: number; height: number } {
  const pitch = tilePitchMm(tileSizeMm, groutMm);
  return { width: width * pitch, height: height * pitch };
}

/** Tiles to buy of one colour: the count plus 10% spare, rounded up. */
export function tilesWithSpare(tileCount: number): number {
  if (tileCount <= 0) return 0;
  // The epsilon keeps float noise (100 * 1.1 = 110.00000000000001) from adding a tile.
  return Math.ceil(tileCount * (1 + TILE_SPARE_FRACTION) - 1e-9);
}

/** Whole sheets of one colour that cover the count plus spare. */
export function tileSheetsNeeded(tileCount: number, tileSizeMm: number): number {
  if (tileCount <= 0) return 0;
  return Math.ceil(tilesWithSpare(tileCount) / tilesPerSheet(tileSizeMm));
}

/** The share of a cell's side taken by grout, for drawing tiles with gaps. */
export function groutFraction(tileSizeMm: number, groutMm: number): number {
  const pitch = tilePitchMm(tileSizeMm, groutMm);
  return pitch > 0 ? Math.max(0, groutMm) / pitch : 0;
}

/** One sheet-sized section of the design, for placing sheet by sheet. */
export interface SheetSection {
  /** Row letter then column number: A1, A2 ... across the top row, B1 ... below. */
  label: string;
  row: number;
  col: number;
  /** First and last column and row it covers, 1-based and inclusive. */
  columns: { from: number; to: number };
  rows: { from: number; to: number };
}

export interface SheetMap {
  across: number;
  down: number;
  sheetSide: number;
  sections: SheetSection[];
}

/** A, B, ... Z, AA, AB ... - the row letters of a sheet map. */
export function sheetRowLetters(row: number): string {
  let n = row + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * Splits a design into sheet-sized sections, numbered A1, A2 ... along the
 * top row, B1, B2 ... along the next, so each sheet can be laid (or a sheet
 * of mesh tiled) and placed in turn. The last row and column can be partial.
 */
export function sheetMap(width: number, height: number, sheetSide: number): SheetMap {
  const side = Math.max(1, Math.floor(sheetSide));
  const across = Math.max(1, Math.ceil(width / side));
  const down = Math.max(1, Math.ceil(height / side));
  const sections: SheetSection[] = [];
  for (let row = 0; row < down; row++) {
    for (let col = 0; col < across; col++) {
      sections.push({
        label: `${sheetRowLetters(row)}${col + 1}`,
        row,
        col,
        columns: { from: col * side + 1, to: Math.min(width, (col + 1) * side) },
        rows: { from: row * side + 1, to: Math.min(height, (row + 1) * side) },
      });
    }
  }
  return { across, down, sheetSide: side, sections };
}
