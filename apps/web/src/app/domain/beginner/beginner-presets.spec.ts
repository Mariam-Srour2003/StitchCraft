import {
  beginnerColorCount,
  beginnerConversionParams,
  presetDetails,
  presetDimensions,
} from './beginner-presets';

const sizing = { fabricCount: 14, drillSizeMm: 2.8 };

describe('beginner presets', () => {
  it('maps Small / Medium / Large to widths per craft', () => {
    expect(presetDimensions('fuse_bead', 'small', 1).width).toBe(22);
    expect(presetDimensions('fuse_bead', 'medium', 1).width).toBe(29);
    expect(presetDimensions('fuse_bead', 'large', 1).width).toBe(58);
    expect(presetDimensions('cross_stitch', 'small', 1).width).toBe(30);
    expect(presetDimensions('cross_stitch', 'large', 1).width).toBe(70);
    expect(presetDimensions('diamond', 'medium', 1).width).toBe(70);
  });

  it('keeps the photo shape for the height', () => {
    expect(presetDimensions('cross_stitch', 'medium', 3 / 2)).toEqual({ width: 50, height: 33 });
    expect(presetDimensions('cross_stitch', 'medium', 1 / 2)).toEqual({ width: 50, height: 100 });
    expect(presetDimensions('cross_stitch', 'medium', NaN)).toEqual({ width: 50, height: 50 });
  });

  it('caps colours between 8 and 12 by craft', () => {
    expect(beginnerColorCount('fuse_bead')).toBe(8);
    expect(beginnerColorCount('cross_stitch')).toBe(10);
    expect(beginnerColorCount('diamond')).toBe(12);
  });

  it('refuses crafts beginner mode does not offer', () => {
    expect(() => beginnerColorCount('color_by_number')).toThrow();
  });

  it('describes the finished size in cm, and boards for fuse beads', () => {
    expect(presetDetails('fuse_bead', 'medium', 1, sizing)).toEqual({
      width: 29,
      height: 29,
      cm: { width: 15, height: 15 },
      boards: 1,
    });
    expect(presetDetails('fuse_bead', 'large', 2, sizing).boards).toBe(2);
    expect(presetDetails('cross_stitch', 'small', 1, sizing)).toMatchObject({
      cm: { width: 5, height: 5 },
      boards: null,
    });
    expect(presetDetails('diamond', 'large', 1, sizing).cm).toEqual({ width: 28, height: 28 });
  });

  it('sends simple settings: capped colours, no blending, specks tidied', () => {
    expect(beginnerConversionParams('fuse_bead', 'large', 2)).toEqual({
      targetType: 'fuse_bead',
      width: 58,
      height: 29,
      colorCount: 8,
      enhance: false,
      cleanup: true,
      dither: 'none',
      beadCatalogueId: 'perler',
    });
    const stitch = beginnerConversionParams('cross_stitch', 'small', 1);
    expect(stitch).toMatchObject({ colorCount: 10, dither: 'none', cleanup: true });
    expect(stitch).not.toHaveProperty('beadCatalogueId');
  });
});
