import { readFileSync } from 'fs';
import { join } from 'path';

import { srgbToLab } from '../space/srgb-lab';
import { DMC_COLORS, findDmcByCode } from './index';

/** Data rows of the checked-in source.csv: code, name, r, g, b (later columns ignored). */
function sourceRows(): { code: string; name: string; r: number; g: number; b: number }[] {
  const [, ...lines] = readFileSync(join(__dirname, 'source.csv'), 'utf8').trim().split(/\r?\n/);
  return lines.map((line) => {
    const [code, name, r, g, b] = line.split(',');
    return { code: code.trim(), name: name.trim(), r: Number(r), g: Number(g), b: Number(b) };
  });
}

describe('DMC dataset', () => {
  it('loads 454 colors', () => {
    expect(DMC_COLORS.length).toBe(454);
  });

  it('has one color per source.csv row, in order, with the same code, name and RGB', () => {
    const rows = sourceRows();
    expect(DMC_COLORS.length).toBe(rows.length);
    rows.forEach((row, i) => {
      const color = DMC_COLORS[i];
      expect(color.code).toBe(row.code);
      expect(color.name).toBe(row.name);
      expect(color.rgb).toEqual({ r: row.r, g: row.g, b: row.b });
    });
  });

  it('has no duplicate codes', () => {
    const codes = new Set(DMC_COLORS.map((c) => c.code));
    expect(codes.size).toBe(DMC_COLORS.length);
  });

  it('every entry has a valid 6-digit hex matching its RGB', () => {
    for (const color of DMC_COLORS) {
      expect(color.hex).toMatch(/^#[0-9A-F]{6}$/);
      const { r, g, b } = color.rgb;
      for (const channel of [r, g, b]) {
        expect(Number.isInteger(channel) && channel >= 0 && channel <= 255).toBe(true);
      }
      expect(color.hex).toBe(
        '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0').toUpperCase()).join(''),
      );
    }
  });

  it('every entry has precomputed Lab matching its RGB', () => {
    for (const color of DMC_COLORS) {
      const lab = srgbToLab(color.rgb);
      expect(color.lab.l).toBeCloseTo(lab.l, 3);
      expect(color.lab.a).toBeCloseTo(lab.a, 3);
      expect(color.lab.b).toBeCloseTo(lab.b, 3);
    }
  });

  it('finds black (310) by code', () => {
    expect(findDmcByCode('310')).toMatchObject({ name: 'Black', hex: '#000000' });
  });

  it('has Blanc (coded "White"), B5200 and Ecru', () => {
    expect(findDmcByCode('White')?.lab.l).toBeGreaterThan(97);
    expect(findDmcByCode('B5200')).toMatchObject({ name: 'Snow White', hex: '#FFFFFF' });
    expect(findDmcByCode('Ecru')).toMatchObject({ name: 'Ecru' });
  });

  it('returns undefined for an unknown code', () => {
    expect(findDmcByCode('not-a-real-code')).toBeUndefined();
  });
});
