import type { GroutColor, MosaicMaterial, PatternMeta } from '@hobbygrid/types';

import {
  CUBE_FACE_SIDE,
  DEFAULT_BASEPLATE_STUDS,
  MOSAIC_MATERIALS,
  STICKY_NOTES_PER_PAD,
} from './mosaic-materials';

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

export interface MosaicSettings {
  /** What the pieces are (#59): glass tiles unless the pattern says otherwise. */
  material: MosaicMaterial;
  /** Side of one piece in mm (a tile, a brick stud, a cube square, a sticky note). */
  tileSizeMm: number;
  /** Gap between pieces in mm (grout for tiles; none for bricks and cubes). */
  groutMm: number;
  groutColor: GroutColor;
  /**
   * Pieces along one side of a building section: a tile sheet, a baseplate,
   * a cube's face; null when pieces go up one by one (sticky notes).
   */
  sectionSide: number | null;
}

type MosaicMeta = Pick<
  PatternMeta,
  'tileSizeMm' | 'groutMm' | 'groutColor' | 'mosaicMaterial' | 'baseplateStuds'
>;

/**
 * A mosaic pattern's material, piece size, gap, grout colour and section
 * size, with defaults filled in. Sizes and gaps the material doesn't allow
 * (a brick is always 8 mm, a cube never has grout) are replaced by its own.
 */
export function mosaicSettings(meta: Partial<MosaicMeta>): MosaicSettings {
  const material = MOSAIC_MATERIALS[meta.mosaicMaterial ?? 'tile'] ?? MOSAIC_MATERIALS.tile;
  const tileSizeMm =
    meta.tileSizeMm && material.sizesMm.includes(meta.tileSizeMm)
      ? meta.tileSizeMm
      : material.id === 'tile' && meta.tileSizeMm && meta.tileSizeMm > 0
        ? meta.tileSizeMm
        : material.defaultSizeMm;
  const groutMm =
    material.gapAdjustable && meta.groutMm !== undefined && meta.groutMm >= 0
      ? meta.groutMm
      : material.defaultGapMm;
  return {
    material: material.id,
    tileSizeMm,
    groutMm,
    groutColor: meta.groutColor ?? DEFAULT_GROUT_COLOR,
    sectionSide: sectionSideFor(material.id, tileSizeMm, meta.baseplateStuds),
  };
}

function sectionSideFor(
  material: MosaicMaterial,
  tileSizeMm: number,
  baseplateStuds: number | undefined,
): number | null {
  switch (material) {
    case 'tile':
      return tilesPerSheetSide(tileSizeMm);
    case 'brick':
      return baseplateStuds && baseplateStuds > 0 ? baseplateStuds : DEFAULT_BASEPLATE_STUDS;
    case 'cube':
      return CUBE_FACE_SIDE;
    default:
      return null;
  }
}

/** Pieces to buy of one colour: the count plus the material's spare share, rounded up. */
export function mosaicPiecesWithSpare(count: number, settings: MosaicSettings): number {
  if (count <= 0) return 0;
  const spare = MOSAIC_MATERIALS[settings.material].spareFraction;
  // The epsilon keeps float noise (100 * 1.1 = 110.00000000000001) from adding a piece.
  return Math.ceil(count * (1 + spare) - 1e-9);
}

/**
 * What to buy of one colour, in the material's unit: whole tile sheets,
 * loose pieces (bricks, cube squares), or pads of sticky notes.
 */
export function mosaicUnitsToBuy(count: number, settings: MosaicSettings): number {
  if (count <= 0) return 0;
  switch (MOSAIC_MATERIALS[settings.material].buy.unit) {
    case 'sheet':
      return tileSheetsNeeded(count, settings.tileSizeMm);
    case 'pad':
    case 'pack': {
      const material = MOSAIC_MATERIALS[settings.material];
      const perUnit = material.buy.perUnit ?? STICKY_NOTES_PER_PAD;
      return Math.ceil(mosaicPiecesWithSpare(count, settings) / perUnit);
    }
    default:
      return mosaicPiecesWithSpare(count, settings);
  }
}

/** Sections (tile sheets, baseplates, cubes) the whole design needs, or null without sections. */
export function mosaicSectionsNeeded(
  width: number,
  height: number,
  settings: MosaicSettings,
): number | null {
  if (!settings.sectionSide) return null;
  return Math.ceil(width / settings.sectionSide) * Math.ceil(height / settings.sectionSide);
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
