import { ciede2000 } from '../difference/ciede2000';
import { hexToRgb, srgbToLab } from '../space/srgb-lab';
import { BASIC_PAINTS, suggestMix } from './paint-mix';

const names = (mix: ReturnType<typeof suggestMix>) =>
  mix?.parts.map((p) => `${p.parts} ${p.paint.name}`).join(' + ');

describe('suggestMix', () => {
  it('uses a paint on its own when it already matches', () => {
    expect(names(suggestMix(hexToRgb('#F5F5F0')))).toBe('1 White');
    expect(suggestMix(hexToRgb('#1F3F99'))?.match).toBe('close');
  });

  it('mixes yellow and blue into green, not grey', () => {
    const mix = suggestMix(hexToRgb('#3A7A2A'))!;
    const used = mix.parts.map((p) => p.paint.name);
    expect(used).toEqual(expect.arrayContaining(['Yellow', 'Blue']));
    // A basic set makes muted greens; a vivid one is only roughly reachable.
    expect(mix.deltaE).toBeLessThan(10);
    expect(suggestMix(hexToRgb('#556B2F'))!.match).toBe('close'); // olive
  });

  it('lightens with white for pastels', () => {
    const mix = suggestMix(hexToRgb('#AFC3E8'))!;
    expect(mix.parts[0].paint.name).toBe('White');
    expect(mix.parts.map((p) => p.paint.name)).toContain('Blue');
  });

  it('reports the colour the mix should give and how far it is', () => {
    const target = hexToRgb('#C08060');
    const mix = suggestMix(target)!;
    const actual = ciede2000(srgbToLab(hexToRgb(mix.hex)), srgbToLab(target));
    expect(Math.abs(actual - mix.deltaE)).toBeLessThan(0.11);
    expect(mix.parts.length).toBeLessThanOrEqual(3);
    for (const p of mix.parts) expect(p.parts).toBeGreaterThanOrEqual(1);
  });

  it('keeps parts in lowest terms and orders them by amount', () => {
    for (const hex of ['#808080', '#E07040', '#406080', '#F0E0A0']) {
      const mix = suggestMix(hexToRgb(hex))!;
      const parts = mix.parts.map((p) => p.parts);
      expect([...parts].sort((a, b) => b - a)).toEqual(parts);
      const g = parts.reduce((a, b) => (b === 0 ? a : gcdOf(a, b)));
      expect(g).toBe(1);
    }
  });

  it('answers null with no paints', () => {
    expect(suggestMix(hexToRgb('#808080'), [])).toBeNull();
    expect(BASIC_PAINTS).toHaveLength(6);
  });
});

function gcdOf(a: number, b: number): number {
  return b === 0 ? a : gcdOf(b, a % b);
}
