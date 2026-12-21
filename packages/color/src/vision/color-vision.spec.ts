import type { PaletteEntry } from '@hobbygrid/types';

import { confusableColors, simulateColorVision } from './color-vision';

const entry = (index: number, hex: string): PaletteEntry =>
  ({
    index,
    symbol: String(index),
    color: { code: String(index), name: hex, hex },
  }) as PaletteEntry;

describe('simulateColorVision', () => {
  it('leaves colours alone for normal vision', () => {
    expect(simulateColorVision('#c81e32', 'normal')).toBe('#C81E32');
  });

  it('applies the published matrices in linear RGB', () => {
    // Machado (2009) deuteranopia: linear red (1, 0, 0) → (0.367322, 0.280085, -0.011820).
    expect(simulateColorVision('#FF0000', 'deuteranopia')).toBe('#A39000');
    // Greys stay grey: each matrix row sums to 1.
    for (const vision of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
      expect(simulateColorVision('#808080', vision)).toBe('#808080');
      expect(simulateColorVision('#FFFFFF', vision)).toBe('#FFFFFF');
    }
  });
});

describe('confusableColors', () => {
  it('finds pairs that look alike only with the given colour vision', () => {
    const palette = [
      entry(0, '#C0392B'),
      entry(1, '#6B8E23'),
      entry(2, '#1F3A93'),
      entry(3, '#FFFFFF'),
    ];
    const pairs = confusableColors(palette, 'deuteranopia');
    expect(pairs.map((p) => [p.a.index, p.b.index])).toEqual([[0, 1]]);
    expect(
      confusableColors(palette, 'tritanopia').some((p) => p.a.index === 0 && p.b.index === 1),
    ).toBe(false);
  });

  it('ignores colours that already look alike with normal vision', () => {
    expect(confusableColors([entry(0, '#808080'), entry(1, '#828282')], 'deuteranopia')).toEqual(
      [],
    );
  });
});
