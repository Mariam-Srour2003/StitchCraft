import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  defaultStrandsForCount,
  drillBagsNeeded,
  estimateMaterial,
  LATCH_HOOK_PIECES_PER_PACK,
  latchHookPacksNeeded,
  formatMaterialQuantity,
  materialColumnLabel,
  NEEDLEPOINT_YARDS_PER_SQUARE_INCH,
  needlepointYarnYards,
  needlepointYarnYardsFraction,
  seedBeadGrams,
  skeinFraction,
  skeinsNeeded,
  stitchesPerSkein,
} from './materials';

describe('materials', () => {
  it('picks the conventional strand count for the fabric', () => {
    expect(defaultStrandsForCount(11)).toBe(3);
    expect(defaultStrandsForCount(14)).toBe(2);
    expect(defaultStrandsForCount(18)).toBe(2);
    expect(defaultStrandsForCount(22)).toBe(1);
  });

  it('lands near the 1800-2000 stitches/skein rule of thumb at 14-count, 2 strands', () => {
    const n = stitchesPerSkein(14, 2);
    expect(n).toBeGreaterThan(1800);
    expect(n).toBeLessThan(2000);
  });

  it('covers more stitches on finer fabric with the same strands', () => {
    expect(stitchesPerSkein(18, 2)).toBeGreaterThan(stitchesPerSkein(14, 2));
  });

  it('rounds skeins up and needs none for zero stitches', () => {
    expect(skeinsNeeded(0, 14)).toBe(0);
    expect(skeinsNeeded(1, 14)).toBe(1);
    expect(skeinsNeeded(stitchesPerSkein(14) + 1, 14)).toBe(2);
  });

  it('adds 10% spare drills and rounds to 200-drill bags', () => {
    expect(drillBagsNeeded(0)).toBe(0);
    expect(drillBagsNeeded(181)).toBe(1); // 199.1 -> 1 bag
    expect(drillBagsNeeded(182)).toBe(2); // 200.2 -> 2 bags
  });

  it('adds 5% spare beads and rounds to 1,000-bead packs', () => {
    expect(beadPacksNeeded(0)).toBe(0);
    expect(beadPacksNeeded(952)).toBe(1); // 999.6 -> 1 pack
    expect(beadPacksNeeded(953)).toBe(2); // 1000.65 -> 2 packs
  });

  it('estimates per pattern type', () => {
    expect(estimateMaterial('fuse_bead', 1500)).toEqual({ quantity: 2, unit: 'pack' });
    expect(estimateMaterial('diamond', 500)).toEqual({ quantity: 3, unit: 'bag' });
    expect(estimateMaterial('cross_stitch', 100, { fabricCount: 14 })).toEqual({
      quantity: 1,
      unit: 'skein',
    });
    expect(estimateMaterial('color_by_number', 100)).toBeNull();
  });

  it('reports unrounded skeins for summing across patterns', () => {
    const per = stitchesPerSkein(14, 2);
    expect(skeinFraction(per / 2, 14, 2)).toBeCloseTo(0.5);
    expect(skeinFraction(0, 14)).toBe(0);
  });

  it('labels the shopping column by pattern type', () => {
    expect(materialColumnLabel('cross_stitch')).toBe('Skeins');
    expect(materialColumnLabel('diamond')).toBe('Drill bags');
    expect(materialColumnLabel('fuse_bead')).toBe('Bead packs');
    expect(materialColumnLabel('color_by_number')).toBeNull();
    expect(materialColumnLabel('bead_weaving')).toBe('Grams');
  });

  it('weighs seed beads: count plus 5% spare at 200 beads a gram, rounded up', () => {
    expect(seedBeadGrams(0, 200, 0.05)).toBe(0);
    // 1,000 beads + 50 spare = 1,050 / 200 = 5.25 g -> 6 g
    expect(seedBeadGrams(1000, 200, 0.05)).toBe(6);
    // 380 + 19 = 399 -> 1.995 g -> 2 g; 381 + 19.05 = 400.05 -> 3 g
    expect(seedBeadGrams(380, 200, 0.05)).toBe(2);
    expect(seedBeadGrams(381, 200, 0.05)).toBe(3);
    // exactly 2 g needs no third gram
    expect(seedBeadGrams(400, 200)).toBe(2);
    expect(seedBeadGrams(1, 200, 0.05)).toBe(1);
  });

  it('bead weaving is bought in grams, from the profile', () => {
    expect(estimateMaterial('bead_weaving', 1000)).toEqual({ quantity: 6, unit: 'gram' });
    expect(estimateMaterial('bead_weaving', 0)).toEqual({ quantity: 0, unit: 'gram' });
  });

  it('estimates backstitch thread from line length', () => {
    expect(backstitchSkeinFraction(0, 14)).toBe(0);
    // 1,000 cells on 14-count = 181 cm of line, ~544 cm of single strand: ~0.16 of a skein.
    const part = backstitchSkeinFraction(1000, 14);
    expect(part).toBeCloseTo(0.162, 2);
    expect(backstitchSkeinFraction(1000, 14, 2)).toBeCloseTo(part * 2);
  });

  it("adds backstitch thread into the same color's skeins", () => {
    const perSkein = stitchesPerSkein(14);
    // Exactly one skein of cross stitches, plus some backstitch, needs a second skein.
    expect(estimateMaterial('cross_stitch', perSkein, { fabricCount: 14 })?.quantity).toBe(1);
    expect(
      estimateMaterial('cross_stitch', perSkein, { fabricCount: 14, backstitchLength: 100 })
        ?.quantity,
    ).toBe(2);
    expect(Object.is(estimateMaterial('cross_stitch', 0)?.quantity, 0)).toBe(true);
    // A color used only for backstitch still needs a skein.
    expect(estimateMaterial('cross_stitch', 0, { backstitchLength: 50 })?.quantity).toBe(1);
  });

  it('adds half and quarter stitches to the same skeins', () => {
    const perSkein = stitchesPerSkein(14);
    expect(estimateMaterial('cross_stitch', perSkein, { partialStitches: 1 })?.quantity).toBe(2);
    expect(estimateMaterial('cross_stitch', 0, { partialStitches: 0.25 })?.quantity).toBe(1);
  });

  describe('needlepoint yarn', () => {
    it('uses about 1.5 yards per square inch of tent stitch, plus 10% spare', () => {
      expect(NEEDLEPOINT_YARDS_PER_SQUARE_INCH).toBe(1.5);
      // 169 stitches = one square inch on 13-mesh
      expect(needlepointYarnYardsFraction(169, 13)).toBeCloseTo(1.65, 9);
      expect(needlepointYarnYards(169, 13)).toBe(2);
      // 100 square inches on 10-mesh: 150 yards + 10% = 165, exactly
      expect(needlepointYarnYards(10_000, 10)).toBe(165);
    });

    it('needs less yarn for the same stitches on a finer mesh (smaller area)', () => {
      expect(needlepointYarnYardsFraction(1000, 18)).toBeLessThan(
        needlepointYarnYardsFraction(1000, 13),
      );
    });

    it('needs nothing for no stitches or no mesh', () => {
      expect(needlepointYarnYards(0, 13)).toBe(0);
      expect(needlepointYarnYards(100, 0)).toBe(0);
    });

    it('estimates yards at the pattern mesh, or 13-mesh when unset', () => {
      expect(estimateMaterial('needlepoint', 169)).toEqual({ quantity: 2, unit: 'yard' });
      expect(estimateMaterial('needlepoint', 10_000, { meshCount: 10 })).toEqual({
        quantity: 165,
        unit: 'yard',
      });
      expect(materialColumnLabel('needlepoint')).toBe('Yarn (yards)');
    });
  });

  describe('latch-hook yarn', () => {
    it('buys packs of 320 pre-cut pieces with 5% spare', () => {
      expect(LATCH_HOOK_PIECES_PER_PACK).toBe(320);
      expect(latchHookPacksNeeded(0)).toBe(0);
      expect(latchHookPacksNeeded(1)).toBe(1);
      // 304 * 1.05 = 319.2 -> one pack; 305 * 1.05 = 320.25 -> two
      expect(latchHookPacksNeeded(304)).toBe(1);
      expect(latchHookPacksNeeded(305)).toBe(2);
    });

    it('estimates packs per colour, whatever the mesh', () => {
      expect(estimateMaterial('latch_hook', 1000)).toEqual({ quantity: 4, unit: 'pack' });
      expect(estimateMaterial('latch_hook', 1000, { meshCount: 5 })).toEqual({
        quantity: 4,
        unit: 'pack',
      });
      expect(materialColumnLabel('latch_hook')).toBe('Yarn packs');
    });

    it('does not count latch-hook knots as fuse beads', () => {
      expect(estimateMaterial('fuse_bead', 1000)).toEqual({ quantity: 2, unit: 'pack' });
    });
  });

  it('mosaic: tiles plus 10% spare in whole sheets for the tile size', () => {
    expect(materialColumnLabel('mosaic')).toBe('Tile sheets');
    // 204 x 1.1 = 224.4 -> 225 = one 15 x 15 sheet of 20 mm tiles (the default size).
    expect(estimateMaterial('mosaic', 204)).toEqual({ quantity: 1, unit: 'sheet' });
    expect(estimateMaterial('mosaic', 205)).toEqual({ quantity: 2, unit: 'sheet' });
    // 10 mm sheets hold 841: 764 x 1.1 = 840.4 -> 841.
    expect(estimateMaterial('mosaic', 764, { tileSizeMm: 10 })).toEqual({
      quantity: 1,
      unit: 'sheet',
    });
  });

  it('pixel quilt: yards of fabric for the squares, in 1/8 yd', () => {
    expect(materialColumnLabel('pixel_quilt')).toBe('Yards');
    // 46 squares, 2" finished (default): 3 strips of 2½" -> ¼ yd.
    expect(estimateMaterial('pixel_quilt', 46)).toEqual({ quantity: 0.25, unit: 'yard' });
    expect(estimateMaterial('pixel_quilt', 200, { quiltSquareIn: 2.5 })).toEqual({
      quantity: 1.25,
      unit: 'yard',
    });
  });

  it('formats quantities as people read them: yards in eighths, the rest as numbers', () => {
    expect(formatMaterialQuantity({ quantity: 0.375, unit: 'yard' })).toBe('⅜ yd');
    expect(formatMaterialQuantity({ quantity: 1.25, unit: 'yard' })).toBe('1¼ yd');
    expect(formatMaterialQuantity({ quantity: 3, unit: 'skein' })).toBe('3');
    expect(formatMaterialQuantity({ quantity: 2, unit: 'sheet' })).toBe('2');
  });
});
