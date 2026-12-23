import { toPublicMeta } from './public-pattern.mapper';

describe('toPublicMeta', () => {
  it('keeps the chart fields, including the drill shape', () => {
    expect(
      toPublicMeta({
        drillSizeMm: 2.8,
        drillShape: 'round',
        progress: [[[1, 3]]],
        conversionJobId: 'j',
      }),
    ).toEqual({ drillSizeMm: 2.8, drillShape: 'round' });
  });

  it('drops an unknown drill shape and anything private', () => {
    expect(toPublicMeta({ drillShape: 'star', fabricCount: 14, copiedFrom: 'x' })).toEqual({
      fabricCount: 14,
    });
    expect(toPublicMeta(null)).toEqual({});
  });
});
