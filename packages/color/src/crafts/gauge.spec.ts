import { cellAspectFor, finishedSizeCm, gaugeFor, storedGauge } from './gauge';

describe('gauge helpers', () => {
  it('gaugeFor: the pattern gauge, else the craft default, null for square crafts', () => {
    expect(gaugeFor('knit_colorwork', {})).toEqual({ stitches: 20, rows: 28 });
    expect(gaugeFor('knit_colorwork', { stitchGauge: 24, rowGauge: 0 })).toEqual({
      stitches: 24,
      rows: 28,
    });
    expect(gaugeFor('cross_stitch', { stitchGauge: 20, rowGauge: 28 })).toBeNull();
  });

  it('storedGauge: only a gauge the pattern itself saved', () => {
    expect(storedGauge('knit_colorwork', {})).toBeNull();
    expect(storedGauge('knit_colorwork', { stitchGauge: 22 })).toBeNull();
    expect(storedGauge('knit_colorwork', { stitchGauge: 22, rowGauge: 30 })).toEqual({
      stitches: 22,
      rows: 30,
    });
    expect(storedGauge('cross_stitch', { stitchGauge: 22, rowGauge: 30 })).toBeNull();
  });

  it('cellAspectFor: rows over stitches for knitting, 1 for square crafts', () => {
    expect(cellAspectFor('knit_colorwork', {})).toBeCloseTo(1.4);
    expect(cellAspectFor('knit_colorwork', { stitchGauge: 22, rowGauge: 33 })).toBeCloseTo(1.5);
    expect(cellAspectFor('cross_stitch', { stitchGauge: 20, rowGauge: 28 })).toBe(1);
  });

  it('finishedSizeCm: stitches and rows over the gauge per 10 cm', () => {
    const size = finishedSizeCm(40, 56, { stitches: 20, rows: 28 });
    expect(size.widthCm).toBeCloseTo(20);
    expect(size.heightCm).toBeCloseTo(20);
  });
});
