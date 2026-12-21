import { isDmcColor } from '@hobbygrid/types';

import { paletteFromOxs, skippedCount } from './oxs-import';

describe('paletteFromOxs', () => {
  it('turns DMC numbers into DMC threads and keeps other colours as custom ones', () => {
    const palette = paletteFromOxs({
      colors: [
        { number: 'DMC 310', name: 'Black', hex: '#000000' },
        { number: 'Anchor 403', name: 'Black', hex: '#1E1108' },
        { number: '', name: '', hex: '#ABCDEF' },
      ],
    });
    expect(palette.map((p) => p.index)).toEqual([0, 1, 2]);
    expect(new Set(palette.map((p) => p.symbol)).size).toBe(3);
    expect(isDmcColor(palette[0].color) && palette[0].color.code).toBe('310');
    expect(palette[1].color).toMatchObject({ hex: '#1E1108', label: 'Anchor 403 Black' });
    expect(palette[2].color).toMatchObject({ hex: '#ABCDEF', label: '#ABCDEF', rgb: { r: 171 } });
  });

  it('adds up what was skipped', () => {
    expect(skippedCount({ skipped: { partStitches: 2, ornaments: 1, backstitches: 3 } })).toBe(6);
  });
});
