import type { DmcColor, MosaicMaterial, PatternMeta } from '@hobbygrid/types';

import { hexToRgb, srgbToLab } from '../space/srgb-lab';

/**
 * What a mosaic can be made of (#59). Every material puts one piece in one
 * cell; they differ in the piece's size, the gap between pieces, how the
 * design is split for building (sheets, baseplates, cubes), how pieces are
 * bought, and whether the colours are a fixed set.
 *
 * - **Glass or ceramic tiles**: the original mosaic (#40), sized and bought
 *   as described in tile-mosaic.ts.
 * - **Building bricks**: 1 x 1 plates or tiles on a stud grid. Studs are
 *   8 mm apart on the common brick systems; baseplates come 16, 32 or 48
 *   studs square. No gap between pieces.
 * - **Puzzle cubes**: a 3 x 3 cube shows 3 x 3 squares per face, so each
 *   cube is one 3 x 3 section of the design; a standard cube is about 57 mm,
 *   19 mm a square. Each cube has the six standard face colours, which are
 *   the only colours available.
 * - **Sticky notes**: the common 3 x 3 in (76 mm) note on a wall or window,
 *   sold in pads of 100.
 * - **Rhinestones** (hotfix or glue-on flatbacks), set in a template for a
 *   T-shirt or bag: SS6 2 mm, SS10 2.8 mm, SS16 3.9 mm and SS20 4.7 mm,
 *   sold by the gross (144). SS20 is the easiest to start with. A gap of
 *   about 1 mm keeps the stones from touching (Planet Rhinestone size chart;
 *   EduTech Wiki, "Hotfix stone"; checked December 2026). The background is
 *   usually left empty: erase it, and only the stones are counted.
 *
 * The fixed colour sets below are generic approximations written for
 * Hobbygrid, named by colour rather than by any maker: check them against
 * the pieces you have, or make a colour set of your own.
 */

export interface MosaicMaterialSpec {
  id: MosaicMaterial;
  /** Shown in the material choice, e.g. "Building bricks". */
  label: string;
  /** One piece, singular and plural: "tile"/"tiles", "plate"/"plates". */
  piece: { one: string; many: string };
  /** Piece sides the user can choose, in mm, and the one a pattern starts with. */
  sizesMm: readonly number[];
  defaultSizeMm: number;
  /** Gap between pieces a pattern starts with, in mm, and whether it can be changed. */
  defaultGapMm: number;
  gapAdjustable: boolean;
  /**
   * How the design is split for building: glass tiles come on mesh sheets,
   * bricks go on baseplates, a puzzle cube shows one 3 x 3 section. Null when
   * pieces are placed one by one (sticky notes).
   */
  section: { one: string; many: string } | null;
  /** Spare pieces bought on top of the count, as a share. */
  spareFraction: number;
  /**
   * How pieces are bought: one by one, on sheets, or in pads or packs of
   * `perUnit` pieces.
   */
  buy: { unit: 'sheet' | 'piece' | 'pad' | 'pack'; label: string; perUnit?: number };
  /** Names for the piece sizes, e.g. 3.9 mm → "SS16"; shown beside the mm. */
  sizeNames?: Readonly<Record<number, string>>;
  /** The only colours the pieces come in, or null for any colour (matched to DMC shades). */
  colors: readonly DmcColor[] | null;
  /** A sentence shown where colours are picked. */
  colorNote: string;
}

export const BRICK_STUD_PITCH_MM = 8;
export const BASEPLATE_SIZES: readonly number[] = [16, 32, 48];
export const DEFAULT_BASEPLATE_STUDS = 32;
export const CUBE_SQUARE_MM = 19;
/** A 3 x 3 puzzle cube shows 3 x 3 squares per face. */
export const CUBE_FACE_SIDE = 3;
export const STICKY_NOTE_MM = 76;
export const STICKY_NOTES_PER_PAD = 100;
/** Rhinestones are sold by the gross. */
export const RHINESTONES_PER_GROSS = 144;
/** Rhinestone sizes in mm and their stone-size names. */
export const RHINESTONE_SIZES: Readonly<Record<number, string>> = {
  2: 'SS6',
  2.8: 'SS10',
  3.9: 'SS16',
  4.7: 'SS20',
};
/** Rhinestones: a few spare for the ones that flip or roll away. */
export const RHINESTONE_SPARE_FRACTION = 0.1;
/** Loose building-brick pieces: a few spares for the ones that go missing. */
export const BRICK_SPARE_FRACTION = 0.05;

function swatch(brand: string, code: string, name: string, hex: string): DmcColor {
  const rgb = hexToRgb(hex);
  return { brand, code, name, hex, rgb, lab: srgbToLab(rgb) };
}

/** Common building-brick colours, named generically. */
export const BRICK_COLORS: readonly DmcColor[] = [
  ['B01', 'White', '#F4F4F4'],
  ['B02', 'Light grey', '#A0A5A9'],
  ['B03', 'Dark grey', '#6C6E68'],
  ['B04', 'Black', '#1B2A34'],
  ['B05', 'Red', '#C91A09'],
  ['B06', 'Dark red', '#720E0F'],
  ['B07', 'Orange', '#FE8A18'],
  ['B08', 'Yellow', '#F2CD37'],
  ['B09', 'Bright light yellow', '#FFF03A'],
  ['B10', 'Tan', '#E4CD9E'],
  ['B11', 'Dark tan', '#958A73'],
  ['B12', 'Light skin', '#F6D7B3'],
  ['B13', 'Medium skin', '#AA7D55'],
  ['B14', 'Reddish brown', '#582A12'],
  ['B15', 'Dark brown', '#352100'],
  ['B16', 'Lime', '#BBE90B'],
  ['B17', 'Green', '#237841'],
  ['B18', 'Dark green', '#184632'],
  ['B19', 'Light aqua', '#ADC3C0'],
  ['B20', 'Medium azure', '#36AEBF'],
  ['B21', 'Medium blue', '#5A93DB'],
  ['B22', 'Blue', '#0055BF'],
  ['B23', 'Dark blue', '#0A3463'],
  ['B24', 'Lavender', '#E1D5ED'],
  ['B25', 'Purple', '#81007B'],
  ['B26', 'Dark pink', '#C870A0'],
  ['B27', 'Bright pink', '#E4ADC8'],
  ['B28', 'Coral', '#FF698F'],
].map(([code, name, hex]) => swatch('Brick', code, name, hex));

/** The six face colours of a standard puzzle cube. */
export const CUBE_COLORS: readonly DmcColor[] = [
  ['W', 'White', '#FFFFFF'],
  ['Y', 'Yellow', '#FFD500'],
  ['R', 'Red', '#B71234'],
  ['O', 'Orange', '#FF5800'],
  ['B', 'Blue', '#0046AD'],
  ['G', 'Green', '#009B48'],
].map(([code, name, hex]) => swatch('Cube', code, name, hex));

/** Sticky-note colours most packs include. */
export const STICKY_NOTE_COLORS: readonly DmcColor[] = [
  ['S1', 'Canary yellow', '#FFF68F'],
  ['S2', 'Neon orange', '#FFA94D'],
  ['S3', 'Neon pink', '#FF7EB6'],
  ['S4', 'Pastel pink', '#F9C6D3'],
  ['S5', 'Lime green', '#C6F26E'],
  ['S6', 'Aqua', '#7FDBF0'],
  ['S7', 'Blue', '#6FA8FF'],
  ['S8', 'Purple', '#B79CFF'],
  ['S9', 'White', '#F7F7F2'],
].map(([code, name, hex]) => swatch('Sticky note', code, name, hex));

/** Common rhinestone colours, named generically. */
export const RHINESTONE_COLORS: readonly DmcColor[] = [
  ['R01', 'Crystal (clear)', '#E8EEF2'],
  ['R02', 'Jet black', '#141414'],
  ['R03', 'Silver', '#B8BCC2'],
  ['R04', 'Gold', '#C9A24A'],
  ['R05', 'Red', '#B3122A'],
  ['R06', 'Light pink', '#F2B6C6'],
  ['R07', 'Fuchsia', '#D0237A'],
  ['R08', 'Orange', '#F07A1E'],
  ['R09', 'Yellow', '#F2D23C'],
  ['R10', 'Light green', '#7FCB6A'],
  ['R11', 'Emerald', '#0B7A4B'],
  ['R12', 'Aqua', '#5CC4D9'],
  ['R13', 'Sapphire', '#1C3F9C'],
  ['R14', 'Purple', '#6A3AA2'],
  ['R15', 'Light purple', '#B79BDB'],
  ['R16', 'Brown', '#7A4A26'],
].map(([code, name, hex]) => swatch('Rhinestone', code, name, hex));

export const MOSAIC_MATERIALS: Readonly<Record<MosaicMaterial, MosaicMaterialSpec>> = {
  tile: {
    id: 'tile',
    label: 'Glass or ceramic tiles',
    piece: { one: 'tile', many: 'tiles' },
    sizesMm: [10, 12, 20, 25],
    defaultSizeMm: 20,
    defaultGapMm: 2,
    gapAdjustable: true,
    section: { one: 'sheet', many: 'sheets' },
    spareFraction: 0.1,
    buy: { unit: 'sheet', label: 'Tile sheets' },
    colors: null,
    colorNote: 'Colours are the closest DMC shades: match each to a tile colour you can buy.',
  },
  brick: {
    id: 'brick',
    label: 'Building bricks',
    piece: { one: 'plate', many: 'plates' },
    sizesMm: [BRICK_STUD_PITCH_MM],
    defaultSizeMm: BRICK_STUD_PITCH_MM,
    defaultGapMm: 0,
    gapAdjustable: false,
    section: { one: 'baseplate', many: 'baseplates' },
    spareFraction: BRICK_SPARE_FRACTION,
    buy: { unit: 'piece', label: '1 x 1 plates' },
    colors: BRICK_COLORS,
    colorNote:
      'Common brick colours, named by colour. Check them against your pieces, or convert with a colour set of your own.',
  },
  cube: {
    id: 'cube',
    label: 'Puzzle cubes',
    piece: { one: 'square', many: 'squares' },
    sizesMm: [CUBE_SQUARE_MM],
    defaultSizeMm: CUBE_SQUARE_MM,
    defaultGapMm: 0,
    gapAdjustable: false,
    section: { one: 'cube', many: 'cubes' },
    spareFraction: 0,
    buy: { unit: 'piece', label: 'Squares' },
    colors: CUBE_COLORS,
    colorNote: 'A puzzle cube only has its six face colours, so the picture uses just those.',
  },
  'sticky-note': {
    id: 'sticky-note',
    label: 'Sticky notes',
    piece: { one: 'note', many: 'notes' },
    sizesMm: [STICKY_NOTE_MM],
    defaultSizeMm: STICKY_NOTE_MM,
    defaultGapMm: 0,
    gapAdjustable: true,
    section: null,
    spareFraction: 0,
    buy: { unit: 'pad', label: `Pads of ${STICKY_NOTES_PER_PAD}`, perUnit: STICKY_NOTES_PER_PAD },
    colors: STICKY_NOTE_COLORS,
    colorNote: 'Colours most sticky-note packs include. Swap any for the colours you have.',
  },
  rhinestone: {
    id: 'rhinestone',
    label: 'Rhinestones',
    piece: { one: 'stone', many: 'stones' },
    sizesMm: Object.keys(RHINESTONE_SIZES).map(Number),
    defaultSizeMm: 3.9,
    defaultGapMm: 1,
    gapAdjustable: true,
    section: null,
    spareFraction: RHINESTONE_SPARE_FRACTION,
    buy: { unit: 'pack', label: 'Gross (144)', perUnit: RHINESTONES_PER_GROSS },
    sizeNames: RHINESTONE_SIZES,
    colors: RHINESTONE_COLORS,
    colorNote:
      'Common rhinestone colours, named generically. Leave the background empty so only the ' +
      'design is set in stones.',
  },
};

/** Every piece size any mosaic material offers, in mm: what a conversion may ask for. */
export const MOSAIC_PIECE_SIZES_MM: readonly number[] = [
  ...new Set(Object.values(MOSAIC_MATERIALS).flatMap((m) => m.sizesMm)),
].sort((a, b) => a - b);

/** "3.9 mm (SS16)", or "20 mm" for sizes without a name. */
export function mosaicSizeLabel(material: MosaicMaterialSpec, mm: number): string {
  const name = material.sizeNames?.[mm];
  return name ? `${mm} mm (${name})` : `${mm} mm`;
}

export const MOSAIC_MATERIAL_OPTIONS: readonly MosaicMaterialSpec[] =
  Object.values(MOSAIC_MATERIALS);

export function mosaicMaterialOf(
  meta: Pick<PatternMeta, 'mosaicMaterial'> | undefined,
): MosaicMaterialSpec {
  return MOSAIC_MATERIALS[meta?.mosaicMaterial ?? 'tile'] ?? MOSAIC_MATERIALS.tile;
}

/** The fixed colours a material's pieces come in, or null for any colour. */
export function mosaicMaterialColors(
  material: MosaicMaterial | undefined,
): readonly DmcColor[] | null {
  return MOSAIC_MATERIALS[material ?? 'tile']?.colors ?? null;
}
