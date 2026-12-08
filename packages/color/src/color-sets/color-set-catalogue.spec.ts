import { catalogueLabel } from '@hobbygrid/types';

import { srgbToLab } from '../space/srgb-lab';
import { colorSetCatalogue } from './color-set-catalogue';

describe('colorSetCatalogue', () => {
  const set = {
    id: 'set-1',
    name: 'Shelf yarn',
    colors: [
      { code: '12', name: 'Moss', hex: '#4a5d23' },
      { name: 'Snow', hex: '#FFFFFF' },
    ],
  };

  it('works out RGB and Lab from the hex', () => {
    const [moss, snow] = colorSetCatalogue(set);
    expect(moss.rgb).toEqual({ r: 0x4a, g: 0x5d, b: 0x23 });
    expect(moss.lab).toEqual(srgbToLab(moss.rgb));
    expect(moss.hex).toBe('#4A5D23');
    expect(snow.lab.l).toBeCloseTo(100, 0);
  });

  it('labels colours with the set name and keeps codes optional', () => {
    const [moss, snow] = colorSetCatalogue(set);
    expect(moss.colorSet).toEqual({ id: 'set-1', name: 'Shelf yarn' });
    expect(catalogueLabel(moss)).toBe('Shelf yarn 12 — Moss');
    expect(snow.code).toBe('');
    expect(catalogueLabel(snow)).toBe('Shelf yarn — Snow');
  });
});
