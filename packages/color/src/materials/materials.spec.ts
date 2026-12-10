import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  defaultStrandsForCount,
  drillBagsNeeded,
  estimateMaterial,
  formatMaterialQuantity,
  materialColumnLabel,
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
