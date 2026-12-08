import type { Rgb } from '@hobbygrid/types';
import {
  catalogueLabel,
  countDecodedCells,
  decodeGrid,
  EMPTY_CELL,
  latticeHasCell,
  PATTERN_TYPE_VALUES,
  pegboardLattice,
} from '@hobbygrid/types';

import {
  buildGridFromPixels,
  chooseThreads,
  cleanupMinRegionSize,
  conversionCatalogue,
  conversionOptions,
  DITHER_STRENGTH,
  effectiveCleanup,
  effectiveDither,
  minPaintAreaCells,
  twoLevelOptions,
  usesSubjectWeighting,
} from './build-grid';
import { colorSetCatalogue } from '../color-sets/color-set-catalogue';
import { DMC_COLORS } from '../dmc';
import { nearestColorIndex } from '../match/nearest-color-index';
import { srgbToLab } from '../space/srgb-lab';
import { subjectWeights } from './subject-weights';

const dmc = (code: string) => {
  const color = DMC_COLORS.find((c) => c.code === code);
  if (!color) throw new Error(`DMC ${code} missing`);
  return color;
};
const DMC_310 = dmc('310');
const DMC_B5200 = dmc('B5200');

function solidBlock(color: Rgb, count: number): Rgb[] {
  return Array.from({ length: count }, () => ({ ...color }));
}

describe('buildGridFromPixels', () => {
  it('throws when the pixel count does not match width*height', () => {
    expect(() => buildGridFromPixels([{ r: 0, g: 0, b: 0 }], 2, 2, 1)).toThrow();
  });

  it('produces a palette no larger than the requested color count', () => {
    const pixels = [
      ...solidBlock({ r: 220, g: 20, b: 20 }, 2),
      ...solidBlock({ r: 20, g: 20, b: 220 }, 2),
    ];
    const { palette } = buildGridFromPixels(pixels, 2, 2, 2);
    expect(palette.length).toBeLessThanOrEqual(2);
    expect(palette.length).toBeGreaterThan(0);
  });

  it('never emits a grid index that is out of range for the palette', () => {
    const pixels = [
      ...solidBlock({ r: 220, g: 20, b: 20 }, 4),
      ...solidBlock({ r: 20, g: 220, b: 20 }, 4),
      ...solidBlock({ r: 20, g: 20, b: 220 }, 4),
    ];
    const { palette, grid } = buildGridFromPixels(pixels, 4, 3, 3);
    const decoded = decodeGrid(grid, 4);
    for (const row of decoded) {
      for (const value of row) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(palette.length);
      }
    }
  });

  it('never returns two palette entries pointing at the same DMC code (dedup)', () => {
    // Two near-identical dark shades are likely to snap to the same nearest
    // DMC thread; the palette must still list each real thread only once.
    const pixels = [...solidBlock({ r: 1, g: 1, b: 1 }, 4), ...solidBlock({ r: 3, g: 3, b: 3 }, 4)];
    const { palette } = buildGridFromPixels(pixels, 4, 2, 2);
    const codes = palette.map((entry) => (entry.color as { code: string }).code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('delivers the requested colour count on a many-coloured image', () => {
    // A smooth two-axis gradient: far more distinct colours than requested,
    // and dense enough that several k-means centres snap to one DMC thread.
    const width = 40;
    const height = 30;
    const pixels: Rgb[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        pixels.push({ r: Math.round((x / width) * 255), g: 90, b: Math.round((y / height) * 255) });
      }
    }
    const { palette, grid } = buildGridFromPixels(pixels, width, height, 20);
    expect(palette).toHaveLength(20);
    // ...and every one of them is actually used.
    const used = new Set(decodeGrid(grid, width).flatMap((row) => Array.from(row)));
    expect(used.size).toBe(20);
  });

  describe('colour blending (dither)', () => {
    // A horizontal grey ramp with only 3 colours allowed: plain mapping makes
    // flat bands, blending mixes neighbouring threads across each band edge.
    const width = 60;
    const height = 20;
    const ramp: Rgb[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = Math.round((x / (width - 1)) * 255);
        ramp.push({ r: v, g: v, b: v });
      }
    }
    const changesAlongRows = (grid: ReturnType<typeof buildGridFromPixels>['grid']) =>
      decodeGrid(grid, width).reduce(
        (sum, row) => sum + row.reduce((n, v, x) => n + (x > 0 && v !== row[x - 1] ? 1 : 0), 0),
        0,
      );

    it('mixes threads across band edges, more at full than at light', () => {
      const none = changesAlongRows(buildGridFromPixels(ramp, width, height, 3).grid);
      const light = changesAlongRows(
        buildGridFromPixels(ramp, width, height, 3, { dither: 'light' }).grid,
      );
      const full = changesAlongRows(
        buildGridFromPixels(ramp, width, height, 3, { dither: 'full' }).grid,
      );
      expect(light).toBeGreaterThan(none);
      expect(full).toBeGreaterThan(light);
    });

    it('uses the same threads with or without blending', () => {
      const codes = (dither?: 'none' | 'full') =>
        buildGridFromPixels(ramp, width, height, 3, { dither })
          .palette.map((e) => (e.color as { code: string }).code)
          .sort();
      expect(codes('full')).toEqual(codes('none'));
    });

    it('is never applied to paint by number', () => {
      expect(effectiveDither('color_by_number', 'full')).toBe('none');
      expect(effectiveDither('diamond', 'light')).toBe('light');
      expect(effectiveDither('cross_stitch', undefined)).toBe('none');
    });
  });

  describe('fuse beads', () => {
    const pixels = [
      ...solidBlock({ r: 230, g: 30, b: 30 }, 6),
      ...solidBlock({ r: 250, g: 250, b: 250 }, 6),
    ];

    it('matches against the chosen bead line, opaque beads only', () => {
      const catalogue = conversionCatalogue('fuse_bead', 'hama-midi');
      const { palette } = buildGridFromPixels(pixels, 4, 3, 2, { catalogue });
      for (const entry of palette) {
        const color = entry.color as { brand?: string; finish?: string; code: string };
        expect(color.brand).toBe('Hama');
        expect(color.finish).toBe('solid');
        expect(color.code).toMatch(/^H\d+/);
      }
    });

    it('uses Perler when no bead line is named, and DMC for every other craft', () => {
      expect(conversionCatalogue('fuse_bead', undefined).every((c) => c.brand === 'Perler')).toBe(
        true,
      );
      expect(
        conversionCatalogue('cross_stitch', 'hama-midi').every((c) => c.brand === undefined),
      ).toBe(true);
    });
  });

  describe("with the user's own colour set", () => {
    const set = colorSetCatalogue({
      id: 'set-1',
      name: 'Shelf yarn',
      colors: [
        { code: 'Y1', name: 'Poppy', hex: '#D02020' },
        { code: 'Y2', name: 'Lagoon', hex: '#2040C0' },
        { name: 'Cream', hex: '#F4EEDC' },
        { code: 'Y4', name: 'Fern', hex: '#3C8C3C' },
      ],
    });
    // A photo-ish gradient with far more shades than the set has.
    const width = 16;
    const height = 8;
    const photo: Rgb[] = Array.from({ length: width * height }, (_, i) => ({
      r: (i * 37) % 256,
      g: (i * 91) % 256,
      b: (i * 53) % 256,
    }));

    it('matches against the set for every craft that allows it', () => {
      for (const type of PATTERN_TYPE_VALUES) {
        expect(conversionCatalogue(type, 'hama-midi', set)).toBe(set);
      }
    });

    it('falls back to the craft default when no set (or an empty one) is given', () => {
      expect(conversionCatalogue('cross_stitch', undefined, undefined)).toBe(DMC_COLORS);
      expect(conversionCatalogue('cross_stitch', undefined, [])).toBe(DMC_COLORS);
    });

    it('puts only set colours in the palette, labelled with the set', () => {
      const { palette, grid } = buildGridFromPixels(photo, width, height, 3, {
        catalogue: conversionCatalogue('diamond', undefined, set),
        dither: 'light',
      });
      expect(palette.length).toBeGreaterThan(0);
      expect(palette.length).toBeLessThanOrEqual(3);
      for (const entry of palette) expect(set).toContain(entry.color);
      expect(catalogueLabel(palette[0].color)).toMatch(/^Shelf yarn /);
      const used = new Set(decodeGrid(grid, width).flatMap((row) => [...row]));
      for (const index of used) expect(index).toBeLessThan(palette.length);
    });

    it('delivers what the set has when more colours are asked for', () => {
      const { palette } = buildGridFromPixels(photo, width, height, 40, {
        catalogue: set,
        cleanup: true,
      });
      expect(palette.length).toBeLessThanOrEqual(set.length);
      for (const entry of palette) expect(set).toContain(entry.color);
    });

    it('works with a one-colour set', () => {
      const one = set.slice(0, 1);
      const { palette } = buildGridFromPixels(photo, width, height, 12, { catalogue: one });
      expect(palette.map((e) => e.color)).toEqual(one);
    });
  });

  it('assigns every palette entry a distinct symbol', () => {
    const pixels = [
      ...solidBlock({ r: 220, g: 20, b: 20 }, 4),
      ...solidBlock({ r: 20, g: 220, b: 20 }, 4),
      ...solidBlock({ r: 20, g: 20, b: 220 }, 4),
      ...solidBlock({ r: 220, g: 220, b: 20 }, 4),
    ];
    const { palette } = buildGridFromPixels(pixels, 4, 4, 4);
    const symbols = palette.map((entry) => entry.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it('preserves grid dimensions', () => {
    const pixels = solidBlock({ r: 100, g: 100, b: 100 }, 20);
    const { grid } = buildGridFromPixels(pixels, 5, 4, 3);
    const decoded = decodeGrid(grid, 5);
    expect(decoded).toHaveLength(4);
    for (const row of decoded) expect(row).toHaveLength(5);
  });

  it('assigns visually distinct regions to different palette entries', () => {
    const pixels = [
      ...solidBlock({ r: 230, g: 10, b: 10 }, 4),
      ...solidBlock({ r: 10, g: 10, b: 230 }, 4),
    ];
    const { grid, palette } = buildGridFromPixels(pixels, 4, 2, 2);
    const decoded = decodeGrid(grid, 4);
    if (palette.length > 1) {
      expect(decoded[0][0]).not.toBe(decoded[1][0]);
    }
  });

  describe('cleanup', () => {
    const red = { r: 220, g: 20, b: 20 };
    const blue = { r: 20, g: 20, b: 220 };
    const green = { r: 20, g: 200, b: 40 };

    /** 10x10 red field with one blue stitch in the middle. */
    function fieldWithSpeck(): Rgb[] {
      const pixels = solidBlock(red, 100);
      pixels[55] = blue;
      return pixels;
    }

    it('is off by default and reports nothing', () => {
      const result = buildGridFromPixels(fieldWithSpeck(), 10, 10, 2);
      expect(result.cleanup).toBeUndefined();
      expect(result.palette).toHaveLength(2);
    });

    it('recolours lone stitches and drops colours nothing uses any more', () => {
      const result = buildGridFromPixels(fieldWithSpeck(), 10, 10, 2, { cleanup: true });
      expect(result.cleanup).toEqual({ strayStitchesRemoved: 1, colorsMerged: 0 });
      expect(result.palette).toHaveLength(1);
      expect(result.grid.every((row) => row.length === 1 && row[0][0] === 0)).toBe(true);
    });

    it('merges a colour used for only a few (clumped) stitches into its closest common colour', () => {
      // 20x20 = 400 cells, threshold max(4, 0.8) = 4: a 2x1 clump of blue is
      // not confetti (the two touch) but is too rare to keep its own thread.
      const pixels = [...solidBlock(red, 200), ...solidBlock(green, 200)];
      pixels[30] = blue;
      pixels[31] = blue;
      const result = buildGridFromPixels(pixels, 20, 20, 3, { cleanup: true });
      expect(result.cleanup).toEqual({ strayStitchesRemoved: 0, colorsMerged: 1 });
      expect(result.palette).toHaveLength(2);
      const decoded = decodeGrid(result.grid, 20);
      expect(decoded[1][10]).toBe(decoded[0][0]);
    });
  });

  it('for paint by number, merges areas too small to paint', () => {
    // 10x10: left half red with a 2-cell blue clump in it, right half blue.
    // The clump isn't confetti (its cells touch) and blue isn't rare.
    const red = { r: 220, g: 20, b: 20 };
    const blue = { r: 20, g: 20, b: 220 };
    const pixels = Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? red : blue));
    pixels[41] = blue;
    pixels[42] = blue;
    const plain = buildGridFromPixels(pixels, 10, 10, 2, { cleanup: true });
    expect(decodeGrid(plain.grid, 10)[4][1]).toBe(decodeGrid(plain.grid, 10)[0][9]);
    const pbn = buildGridFromPixels(pixels, 10, 10, 2, { cleanup: true, minRegionSize: 4 });
    expect(pbn.cleanup?.regionsMerged).toBe(1);
    const rows = decodeGrid(pbn.grid, 10);
    expect(rows[4][1]).toBe(rows[0][0]); // clump is red now
  });

  describe('transparent pixels', () => {
    const RED = { r: 220, g: 20, b: 20 };
    const BLUE = { r: 20, g: 20, b: 220 };
    const WHITE = { r: 255, g: 255, b: 255 };
    const GREEN = { r: 20, g: 200, b: 40 };

    /** 10x10: a red square with a blue stripe, on a transparent border two cells wide. */
    function sprite(hidden: Rgb = WHITE) {
      const pixels: Rgb[] = [];
      const transparent = new Uint8Array(100);
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
          const inside = x >= 2 && x < 8 && y >= 2 && y < 8;
          if (!inside) transparent[y * 10 + x] = 1;
          pixels.push(!inside ? hidden : y === 4 ? BLUE : RED);
        }
      }
      return { pixels, transparent };
    }

    it('become empty cells', () => {
      const { pixels, transparent } = sprite();
      const { grid, palette } = buildGridFromPixels(pixels, 10, 10, 4, { transparent });
      const rows = decodeGrid(grid, 10);
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
          const empty = rows[y][x] === EMPTY_CELL;
          expect(empty).toBe(!!transparent[y * 10 + x]);
        }
      }
      expect(palette).toHaveLength(2);
    });

    it('take no part in choosing the palette', () => {
      // The same threads as converting the opaque square alone: neither a
      // loud green hidden under the transparency nor white (no white border
      // of beads around a sprite) costs a colour.
      const inner = sprite().pixels.filter((_, i) => !sprite().transparent[i]);
      const alone = buildGridFromPixels(inner, 6, 6, 3).palette.map((p) => p.color.code);
      expect(alone).toHaveLength(2);
      for (const hidden of [GREEN, WHITE]) {
        const { pixels, transparent } = sprite(hidden);
        const { palette } = buildGridFromPixels(pixels, 10, 10, 3, { transparent });
        expect(palette.map((p) => p.color.code)).toEqual(alone);
      }
    });

    it('blending neither leaks into them nor carries error across them', () => {
      // Dark grey on the left, light grey on the right, a transparent column
      // between: with blending and no gap the right column picks up the left
      // column's error and some of its stitches go dark.
      const width = 3;
      const height = 30;
      const pixels: Rgb[] = [];
      const transparent = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        pixels.push({ r: 100, g: 100, b: 100 }, { r: 0, g: 0, b: 0 }, { r: 200, g: 200, b: 200 });
        transparent[y * width + 1] = 1;
      }
      const catalogue = [DMC_310, DMC_B5200];
      const { grid, palette } = buildGridFromPixels(pixels, width, height, 2, {
        transparent,
        dither: 'full',
        catalogue,
      });
      const rows = decodeGrid(grid, width);
      const white = palette.findIndex((p) => p.color.code === 'B5200');
      expect(rows.every((row) => row[1] === EMPTY_CELL)).toBe(true);
      expect(rows.every((row) => row[2] === white)).toBe(true);
      expect(new Set(rows.map((row) => row[0])).size).toBe(2); // the grey still blends
    });

    it('stay empty through cleanup, and never fill a lone stitch next to them', () => {
      const { pixels, transparent } = sprite();
      // A single blue stitch on the red, touching the transparent border.
      pixels[2 * 10 + 2] = BLUE;
      const result = buildGridFromPixels(pixels, 10, 10, 4, {
        transparent,
        cleanup: true,
        minRegionSize: 3,
      });
      const rows = decodeGrid(result.grid, 10);
      for (let i = 0; i < 100; i++) {
        expect(rows[Math.floor(i / 10)][i % 10] === EMPTY_CELL).toBe(!!transparent[i]);
      }
      expect(result.cleanup?.strayStitchesRemoved).toBe(1);
    });

    it('an image that is all transparent becomes an empty pattern', () => {
      const result = buildGridFromPixels(solidBlock(RED, 4), 2, 2, 4, {
        transparent: new Uint8Array([1, 1, 1, 1]),
        cleanup: true,
        dither: 'full',
      });
      expect(result.palette).toEqual([]);
      expect(decodeGrid(result.grid, 2).every((row) => row.every((v) => v === EMPTY_CELL))).toBe(
        true,
      );
    });

    it('with no transparent pixel, converts exactly as without a mask', () => {
      const pixels = Array.from({ length: 400 }, (_, i) => ({
        r: (i * 7) % 256,
        g: (i * 13) % 256,
        b: (i * 29) % 256,
      }));
      for (const options of [{}, { dither: 'light' as const, cleanup: true }]) {
        expect(
          buildGridFromPixels(pixels, 20, 20, 8, { ...options, transparent: new Uint8Array(400) }),
        ).toEqual(buildGridFromPixels(pixels, 20, 20, 8, options));
      }
    });

    it('rejects a mask of the wrong length', () => {
      expect(() =>
        buildGridFromPixels(solidBlock(RED, 4), 2, 2, 2, { transparent: new Uint8Array(3) }),
      ).toThrow();
    });
  });

  describe('pixel art', () => {
    it('never blends and never cleans up', () => {
      expect(effectiveDither('cross_stitch', 'full', true)).toBe('none');
      expect(effectiveDither('diamond', 'light', false)).toBe('light');
      expect(effectiveCleanup(true, true)).toBe(false);
      expect(effectiveCleanup(true, false)).toBe(true);
      expect(effectiveCleanup(undefined)).toBe(false);
    });
  });

  describe('subject weighting', () => {
    // A 30x30 picture: two blues above, two greens below, and a small
    // skin-coloured "face" (4x4) in the sky.
    const SKY: Rgb = { r: 110, g: 160, b: 225 };
    const SKY_DARK: Rgb = { r: 70, g: 110, b: 190 };
    const GRASS: Rgb = { r: 60, g: 150, b: 60 };
    const GRASS_DARK: Rgb = { r: 30, g: 90, b: 40 };
    const SKIN: Rgb = { r: 230, g: 175, b: 145 };
    const SIZE = 30;
    const face = { x: 12 / SIZE, y: 6 / SIZE, width: 4 / SIZE, height: 4 / SIZE };
    const pixels: Rgb[] = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x >= 12 && x < 16 && y >= 6 && y < 10) pixels.push(SKIN);
        else if (y < 15) pixels.push(x < 15 ? SKY : SKY_DARK);
        else pixels.push(x < 15 ? GRASS : GRASS_DARK);
      }
    }
    // A tiny face in a toy picture needs a strong weight to win one of four colours.
    const strong = { weight: 20, margin: { top: 0, bottom: 0, side: 0 }, falloff: 0 };
    const threadFor = (result: ReturnType<typeof buildGridFromPixels>, x: number, y: number) =>
      result.palette[decodeGrid(result.grid, SIZE)[y][x]].color;
    const distance = (a: Rgb, b: Rgb) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

    it('gives the face a colour that unweighted selection leaves out', () => {
      const plain = buildGridFromPixels(pixels, SIZE, SIZE, 4);
      const focused = buildGridFromPixels(pixels, SIZE, SIZE, 4, {
        subjects: [face],
        subjectWeighting: strong,
      });
      expect(distance(threadFor(plain, 13, 7).rgb, SKIN)).toBeGreaterThan(100);
      expect(distance(threadFor(focused, 13, 7).rgb, SKIN)).toBeLessThan(30);
    });

    it('still maps every pixel to its nearest chosen thread (mapping is unweighted)', () => {
      const focused = buildGridFromPixels(pixels, SIZE, SIZE, 4, {
        subjects: [face],
        subjectWeighting: strong,
      });
      const rows = decodeGrid(focused.grid, SIZE);
      const threadLabs = focused.palette.map((p) => p.color.lab);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const lab = srgbToLab(pixels[y * SIZE + x]);
          expect(rows[y][x]).toBe(nearestColorIndex(lab, threadLabs));
        }
      }
    });

    it('changes nothing without a subject', () => {
      const plain = buildGridFromPixels(pixels, SIZE, SIZE, 3);
      expect(buildGridFromPixels(pixels, SIZE, SIZE, 3, { subjects: [] })).toEqual(plain);
      expect(chooseThreads(pixels, 3, undefined, subjectWeights(SIZE, SIZE, []))).toEqual(
        chooseThreads(pixels, 3),
      );
    });

    it('is on by default for every craft but paint by number, unless asked otherwise', () => {
      expect(usesSubjectWeighting('cross_stitch', undefined)).toBe(true);
      expect(usesSubjectWeighting('diamond', undefined)).toBe(true);
      expect(usesSubjectWeighting('fuse_bead', undefined)).toBe(true);
      expect(usesSubjectWeighting('color_by_number', undefined)).toBe(false);
      expect(usesSubjectWeighting(undefined, undefined)).toBe(true);
      expect(usesSubjectWeighting('cross_stitch', false)).toBe(false);
      expect(usesSubjectWeighting('color_by_number', true)).toBe(true);
    });
  });

  describe('canvas crafts', () => {
    it('never blends latch hook, and blends needlepoint only when asked', () => {
      expect(effectiveDither('latch_hook', 'full')).toBe('none');
      expect(effectiveDither('needlepoint', undefined)).toBe('none');
      expect(effectiveDither('needlepoint', 'light')).toBe('light');
    });

    it('match DMC thread as the closest stranded-cotton reference', () => {
      for (const type of ['needlepoint', 'latch_hook'] as const) {
        expect(conversionCatalogue(type, 'hama-midi').every((c) => c.brand === undefined)).toBe(
          true,
        );
      }
    });

    it('cleans latch hook up harder: specks below the craft minimum, not only lone knots', () => {
      expect(cleanupMinRegionSize('latch_hook', 100 * 100)).toBe(4);
      expect(cleanupMinRegionSize('needlepoint', 100 * 100)).toBeUndefined();
      expect(cleanupMinRegionSize('cross_stitch', 100 * 100)).toBeUndefined();
      expect(cleanupMinRegionSize(undefined, 100)).toBeUndefined();
      expect(cleanupMinRegionSize('color_by_number', 300 * 300)).toBe(minPaintAreaCells(300 * 300));
    });

    it('a 3-knot speck survives needlepoint cleanup but not latch-hook cleanup', () => {
      // 10x10: left half red with a 3-cell blue clump in it, right half blue.
      const red = { r: 220, g: 20, b: 20 };
      const blue = { r: 20, g: 20, b: 220 };
      const pixels = Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? red : blue));
      pixels[41] = blue;
      pixels[42] = blue;
      pixels[43] = blue;
      const convert = (type: 'needlepoint' | 'latch_hook') =>
        decodeGrid(
          buildGridFromPixels(pixels, 10, 10, 2, {
            cleanup: true,
            minRegionSize: cleanupMinRegionSize(type, 100),
          }).grid,
          10,
        );
      const needlepoint = convert('needlepoint');
      expect(needlepoint[4][2]).toBe(needlepoint[0][9]); // speck kept (blue)
      const latch = convert('latch_hook');
      expect(latch[4][2]).toBe(latch[0][0]); // speck now red
    });
  });

  describe('on a hexagon pegboard', () => {
    const HEX = pegboardLattice('hexagon');
    const red = { r: 220, g: 20, b: 20 };
    const green = { r: 20, g: 200, b: 40 };
    const blue = { r: 20, g: 20, b: 220 };

    /** Red where the 5-across hexagon has pegs, green everywhere else. */
    function board(): Rgb[] {
      return Array.from({ length: 25 }, (_, i) =>
        latticeHasCell(HEX, i % 5, Math.floor(i / 5), 5, 5) ? red : green,
      );
    }

    it('leaves the cells off the board empty and ignores their colours', () => {
      for (const dither of ['none', 'full'] as const) {
        const { grid, palette } = buildGridFromPixels(board(), 5, 5, 4, { lattice: HEX, dither });
        // no green: the off-board pixels never compete for a colour
        expect(palette.every((p) => p.color.rgb.r > p.color.rgb.g)).toBe(true);
        const rows = decodeGrid(grid, 5);
        const text = rows.map((row) => [...row].map((v) => (v < 0 ? '.' : '#')).join(''));
        expect(text).toEqual(['.###.', '####.', '#####', '####.', '.###.']);
        expect(countDecodedCells(rows, palette.length).reduce((a, b) => a + b, 0)).toBe(19);
      }
    });

    it('cleans up with the 6 pegs a peg touches', () => {
      // Two blue beads at (2,3) and (1,2): square neighbours (diagonal) but not
      // touching on the hex lattice, where row 3 sits half a peg right, so
      // (2,3) touches (2,2) and (3,2) above it.
      const pixels = Array.from({ length: 49 }, () => red);
      pixels[3 * 7 + 2] = blue;
      pixels[2 * 7 + 1] = blue;
      const square = buildGridFromPixels(pixels, 7, 7, 2, { cleanup: true });
      expect(square.cleanup?.strayStitchesRemoved).toBe(0);
      const hex = buildGridFromPixels(pixels, 7, 7, 2, { cleanup: true, lattice: HEX });
      expect(hex.cleanup?.strayStitchesRemoved).toBe(2);
      expect(hex.palette).toHaveLength(1);
    });
  });
});

describe('conversionOptions', () => {
  it('clears latch-hook specks, scaled down on a smaller preview grid', () => {
    const settings = { targetType: 'latch_hook' as const, cleanup: true };
    expect(conversionOptions(settings, 100 * 100).minRegionSize).toBe(4);
    expect(conversionOptions(settings, 100 * 100, 50 * 50).minRegionSize).toBe(2);
    expect(
      conversionOptions({ targetType: 'needlepoint' }, 100 * 100).minRegionSize,
    ).toBeUndefined();
  });

  it('applies the craft rules to the converter settings', () => {
    const options = conversionOptions(
      { targetType: 'cross_stitch', cleanup: true, dither: 'light' },
      100 * 100,
    );
    expect(options).toEqual({
      cleanup: true,
      dither: 'light',
      catalogue: DMC_COLORS,
      minRegionSize: undefined,
    });
  });

  it('never blends for paint by number, and sets a paint-area threshold', () => {
    const options = conversionOptions({ targetType: 'color_by_number', dither: 'full' }, 200 * 200);
    expect(options.dither).toBe('none');
    expect(options.minRegionSize).toBe(minPaintAreaCells(200 * 200));
  });

  it('shrinks the paint-area threshold for a smaller stand-in grid, never below 2', () => {
    const full = minPaintAreaCells(500 * 500);
    const half = conversionOptions({ targetType: 'color_by_number' }, 500 * 500, 250 * 250);
    expect(half.minRegionSize).toBe(Math.max(2, Math.round(full / 4)));
    const tiny = conversionOptions({ targetType: 'color_by_number' }, 500 * 500, 10 * 10);
    expect(tiny.minRegionSize).toBe(2);
  });

  it('matches fuse beads against the chosen bead line', () => {
    const options = conversionOptions(
      { targetType: 'fuse_bead', beadCatalogueId: 'hama-midi' },
      100,
    );
    expect(options.catalogue).toEqual(conversionCatalogue('fuse_bead', 'hama-midi'));
    expect(options.catalogue).not.toBe(DMC_COLORS);
  });

  it('has a blending strength for every mode', () => {
    expect(DITHER_STRENGTH).toEqual({ none: 0, light: 0.5, full: 1 });
  });
});

describe('two-level conversion (filet crochet)', () => {
  const black = { r: 10, g: 10, b: 10 };
  const white = { r: 250, g: 250, b: 250 };
  // A dark plus sign on a light background, 3 x 3.
  const plus = [white, black, white, black, black, black, white, black, white];

  it('turns dark cells into filled blocks in one white thread and light cells into open mesh', () => {
    const options = { twoLevel: twoLevelOptions('crochet_filet', undefined) };
    const { palette, grid } = buildGridFromPixels(plus, 3, 3, 24, options);
    expect(palette).toHaveLength(1);
    expect(palette[0].color).toMatchObject({ code: 'White' });
    expect(decodeGrid(grid, 3).map((r) => Array.from(r))).toEqual([
      [-1, 0, -1],
      [0, 0, 0],
      [-1, 0, -1],
    ]);
  });

  it('follows a user cut-off instead of Otsu', () => {
    const grey = { r: 140, g: 140, b: 140 };
    const pixels = [black, grey, white];
    const at = (cutoff: number) =>
      Array.from(
        decodeGrid(
          buildGridFromPixels(pixels, 3, 1, 2, {
            twoLevel: twoLevelOptions('crochet_filet', cutoff),
          }).grid,
          3,
        )[0],
      );
    expect(at(100)).toEqual([0, -1, -1]);
    expect(at(200)).toEqual([0, 0, -1]);
  });

  it('cleans up lone blocks and lone holes', () => {
    const pixels = [
      ...[white, white, white, white],
      ...[white, black, white, white],
      ...[white, white, white, white],
    ];
    const { grid, palette, cleanup } = buildGridFromPixels(pixels, 4, 3, 2, {
      cleanup: true,
      twoLevel: twoLevelOptions('crochet_filet', 128),
    });
    expect(cleanup).toEqual({ strayStitchesRemoved: 1, colorsMerged: 0 });
    expect(decodeGrid(grid, 4).flatMap((r) => Array.from(r))).toEqual(new Array(12).fill(-1));
    expect(palette).toEqual([]);
  });

  it('only applies to crafts converted in two levels', () => {
    expect(twoLevelOptions('crochet_tapestry', 100)).toBeUndefined();
    expect(twoLevelOptions(undefined, undefined)).toBeUndefined();
    expect(twoLevelOptions('crochet_filet', 90)?.cutoff).toBe(90);
  });
});
