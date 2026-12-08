import { tileAndQuiltMeta } from './craft-meta';

describe('tileAndQuiltMeta', () => {
  it('mosaics keep their tile size and grout, with defaults filled in', () => {
    expect(tileAndQuiltMeta({ targetType: 'mosaic', tileSizeMm: 10, groutMm: 1.5 })).toEqual({
      tileSizeMm: 10,
      groutMm: 1.5,
      groutColor: 'grey',
    });
    expect(tileAndQuiltMeta({ targetType: 'mosaic' })).toEqual({
      tileSizeMm: 20,
      groutMm: 2,
      groutColor: 'grey',
    });
  });

  it('pixel quilts keep their square size (2" by default)', () => {
    expect(tileAndQuiltMeta({ targetType: 'pixel_quilt', quiltSquareIn: 2.5 })).toEqual({
      quiltSquareIn: 2.5,
    });
    expect(tileAndQuiltMeta({ targetType: 'pixel_quilt' })).toEqual({ quiltSquareIn: 2 });
  });

  it('other crafts get nothing', () => {
    expect(tileAndQuiltMeta({ targetType: 'cross_stitch', tileSizeMm: 20 })).toEqual({});
    expect(tileAndQuiltMeta({ targetType: 'fuse_bead' })).toEqual({});
  });
});
