import {
  DEFAULT_GROUT_MM,
  DEFAULT_TILE_SIZE_MM,
  groutFraction,
  MOSAIC_TILE_SIZES_MM,
  mosaicFinishedSizeMm,
  mosaicSettings,
  sheetMap,
  sheetRowLetters,
  tilePitchMm,
  tileSheetsNeeded,
  tilesPerSheet,
  tilesPerSheetSide,
  tilesWithSpare,
} from './tile-mosaic';

describe('tile mosaic', () => {
  it('offers 10, 12, 20 and 25 mm tiles, 20 mm with a 2 mm gap by default', () => {
    expect(MOSAIC_TILE_SIZES_MM).toEqual([10, 12, 20, 25]);
    expect(DEFAULT_TILE_SIZE_MM).toBe(20);
    expect(DEFAULT_GROUT_MM).toBe(2);
  });

  it('sizes the piece as cells x (tile + grout)', () => {
    expect(tilePitchMm(20, 2)).toBe(22);
    expect(mosaicFinishedSizeMm(30, 20, 20, 2)).toEqual({ width: 660, height: 440 });
    expect(mosaicFinishedSizeMm(10, 10, 10, 0)).toEqual({ width: 100, height: 100 });
    // A negative gap is treated as none.
    expect(tilePitchMm(12, -1)).toBe(12);
  });

  it('draws the grout as its share of the pitch', () => {
    expect(groutFraction(20, 2)).toBeCloseTo(2 / 22);
    expect(groutFraction(20, 0)).toBe(0);
  });

  it('knows the usual ~30 cm sheet for each tile size', () => {
    expect(tilesPerSheetSide(10)).toBe(29); // 841 tiles
    expect(tilesPerSheetSide(12)).toBe(23); // 529 tiles
    expect(tilesPerSheetSide(20)).toBe(15); // 225 tiles
    expect(tilesPerSheetSide(25)).toBe(12); // 144 tiles
    expect(tilesPerSheet(20)).toBe(225);
    // Other sizes: as many as fit along 30 cm.
    expect(tilesPerSheetSide(15)).toBe(20);
  });

  it('adds 10% spare tiles, rounded up', () => {
    expect(tilesWithSpare(0)).toBe(0);
    expect(tilesWithSpare(1)).toBe(2); // 1.1
    expect(tilesWithSpare(10)).toBe(11);
    expect(tilesWithSpare(45)).toBe(50); // 49.5
    expect(tilesWithSpare(100)).toBe(110); // exactly 110, no float creep
  });

  it('rounds tiles plus spare up to whole sheets', () => {
    expect(tileSheetsNeeded(0, 20)).toBe(0);
    expect(tileSheetsNeeded(204, 20)).toBe(1); // 224.4 -> 225 = one sheet of 225
    expect(tileSheetsNeeded(205, 20)).toBe(2); // 225.5 -> 226
    expect(tileSheetsNeeded(130, 25)).toBe(1); // 143 of 144
    expect(tileSheetsNeeded(131, 25)).toBe(2); // 144.1 -> 145
    expect(tileSheetsNeeded(900, 10)).toBe(2); // 990 of 841 a sheet
  });

  it('letters sheet rows A..Z, then AA', () => {
    expect(sheetRowLetters(0)).toBe('A');
    expect(sheetRowLetters(25)).toBe('Z');
    expect(sheetRowLetters(26)).toBe('AA');
    expect(sheetRowLetters(27)).toBe('AB');
  });

  it('splits a design into sheet sections A1, A2 ... with partial last ones', () => {
    const map = sheetMap(40, 20, 15);
    expect(map).toMatchObject({ across: 3, down: 2, sheetSide: 15 });
    expect(map.sections.map((s) => s.label)).toEqual(['A1', 'A2', 'A3', 'B1', 'B2', 'B3']);
    expect(map.sections[0]).toMatchObject({
      columns: { from: 1, to: 15 },
      rows: { from: 1, to: 15 },
    });
    expect(map.sections[2].columns).toEqual({ from: 31, to: 40 });
    expect(map.sections[3]).toMatchObject({ row: 1, col: 0, rows: { from: 16, to: 20 } });
  });

  it('a design smaller than a sheet is one section', () => {
    const map = sheetMap(8, 5, 15);
    expect(map.sections).toEqual([
      { label: 'A1', row: 0, col: 0, columns: { from: 1, to: 8 }, rows: { from: 1, to: 5 } },
    ]);
  });

  it('fills in a mosaic pattern’s settings: 20 mm tiles, 2 mm grey grout', () => {
    expect(mosaicSettings({})).toEqual({
      material: 'tile',
      tileSizeMm: 20,
      groutMm: 2,
      groutColor: 'grey',
      sectionSide: 15,
    });
    expect(mosaicSettings({ tileSizeMm: 10, groutMm: 0, groutColor: 'black' })).toEqual({
      material: 'tile',
      tileSizeMm: 10,
      groutMm: 0,
      groutColor: 'black',
      sectionSide: 29,
    });
  });
});
