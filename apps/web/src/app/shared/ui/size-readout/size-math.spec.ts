import { computeCanvasSize, computeFinishedSize } from './size-math';

describe('computeFinishedSize', () => {
  it('divides grid size by fabric count for cross-stitch', () => {
    const size = computeFinishedSize('cross_stitch', 140, 100, 14);
    expect(size?.inches.width).toBeCloseTo(10, 5);
    expect(size?.inches.height).toBeCloseTo(7.142857, 5);
  });

  it('divides grid size by fabric count for color-by-number the same way', () => {
    const size = computeFinishedSize('color_by_number', 28, 14, 14);
    expect(size?.inches.width).toBeCloseTo(2, 5);
    expect(size?.inches.height).toBeCloseTo(1, 5);
  });

  it('multiplies grid size by drill size (mm) for diamond painting, then converts to inches', () => {
    const size = computeFinishedSize('diamond', 100, 50, 2.5);
    // 100 * 2.5mm = 250mm = 9.842... in
    expect(size?.inches.width).toBeCloseTo(250 / 25.4, 5);
    expect(size?.inches.height).toBeCloseTo(125 / 25.4, 5);
  });

  it('sizes fuse beads by bead size, like drills', () => {
    const size = computeFinishedSize('fuse_bead', 29, 29, 5);
    expect(size?.cm.width).toBeCloseTo(14.5, 5);
  });

  it('sizes knitting by gauge: stitches and rows per 10 cm', () => {
    // 40 stitches at 20 sts/10 cm = 20 cm; 56 rows at 28 rows/10 cm = 20 cm.
    const size = computeFinishedSize('knit_colorwork', 40, 56, 20, 28);
    expect(size?.cm.width).toBeCloseTo(20, 5);
    expect(size?.cm.height).toBeCloseTo(20, 5);
    expect(size?.inches.width).toBeCloseTo(20 / 2.54, 5);
  });

  it('sizes mosaics as cells x (tile + grout)', () => {
    // 30 x 20 tiles of 20 mm with 2 mm grout: 660 x 440 mm.
    const size = computeFinishedSize('mosaic', 30, 20, 20, null, undefined, 2);
    expect(size?.cm.width).toBeCloseTo(66, 5);
    expect(size?.cm.height).toBeCloseTo(44, 5);
    // No grout given: tiles edge to edge.
    expect(computeFinishedSize('mosaic', 10, 10, 25)?.cm.width).toBeCloseTo(25, 5);
  });

  it('sizes pixel quilts by the finished square, not the cut one', () => {
    // 40 x 30 squares of 2" finished = 80 x 60" (cut squares are 2½").
    const size = computeFinishedSize('pixel_quilt', 40, 30, 2);
    expect(size?.inches).toEqual({ width: 80, height: 60 });
    expect(size?.cm.width).toBeCloseTo(203.2, 5);
  });

  it('also reports centimetres', () => {
    const size = computeFinishedSize('cross_stitch', 14, 14, 14);
    expect(size?.cm.width).toBeCloseTo(2.54, 5);
  });

  it('returns null for a non-positive fabric count / drill size', () => {
    expect(computeFinishedSize('cross_stitch', 100, 100, 0)).toBeNull();
    expect(computeFinishedSize('diamond', 100, 100, -1)).toBeNull();
  });

  it('divides by canvas mesh (holes per inch) for needlepoint and latch hook', () => {
    expect(computeFinishedSize('needlepoint', 130, 65, 13)?.inches).toEqual({
      width: 10,
      height: 5,
    });
    expect(computeFinishedSize('latch_hook', 75, 30, 3.75)?.inches).toEqual({
      width: 20,
      height: 8,
    });
  });

  it('adds the canvas margin on every side for canvas crafts only', () => {
    const canvas = computeCanvasSize('needlepoint', 130, 65, 13);
    expect(canvas?.marginInches).toBe(2);
    expect(canvas?.inches).toEqual({ width: 14, height: 9 });
    expect(canvas?.cm.width).toBeCloseTo(35.56, 5);
    expect(computeCanvasSize('latch_hook', 75, 30, 3.75)?.inches).toEqual({
      width: 24,
      height: 12,
    });
    expect(computeCanvasSize('cross_stitch', 140, 140, 14)).toBeNull();
    expect(computeCanvasSize('needlepoint', 10, 10, 0)).toBeNull();
  });

  it('seed beads: Delica width x the lattice, tall beads plus the half-bead stagger', () => {
    // peyote, 40 x 32 beads of 1.3 x 1.6 mm: 52 mm wide, (32 + 0.5) x 1.6 = 52 mm tall
    const size = computeFinishedSize('bead_weaving', 40, 32, 1.3, null, {
      offset: 'columns',
      cellAspect: 1.6 / 1.3,
    });
    expect(size?.cm.width).toBeCloseTo(5.2, 5);
    expect(size?.cm.height).toBeCloseTo(5.2, 5);
  });
});
