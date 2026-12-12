import type { BeadCatalogue, DmcColor } from '@hobbygrid/types';

import { srgbToLab } from '../space/srgb-lab';
import { BEAD_CATALOGUES, findBeadCatalogue } from './index';
import {
  beadSizeClass,
  compatibleCatalogues,
  convertPattern,
  findSubstitutes,
  matchQuality,
} from './substitutes';

function catalogue(id: string): BeadCatalogue {
  const found = findBeadCatalogue(id);
  if (!found) throw new Error(`${id} missing`);
  return found;
}

function bead(code: string, hex: string, finish: DmcColor['finish'] = 'solid'): DmcColor {
  const rgb = {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
  return { code, name: code, hex, rgb, lab: srgbToLab(rgb), brand: 'Test', finish };
}

function testLine(colors: DmcColor[]): BeadCatalogue {
  return { id: 'test', brand: 'Test', line: 'Test', beadSizeMm: 5, colors };
}

describe('matchQuality', () => {
  it.each([
    [0, 'Exact'],
    [0.99, 'Exact'],
    [1, 'Very close'],
    [2.9, 'Very close'],
    [3, 'Close'],
    [5.9, 'Close'],
    [6, 'Noticeable'],
    [11.9, 'Noticeable'],
    [12, 'Different'],
    [40, 'Different'],
  ])('ΔE %d is %s', (deltaE, quality) => {
    expect(matchQuality(deltaE)).toBe(quality);
  });
});

describe('findSubstitutes', () => {
  it("finds a white Hama Midi bead for Perler's White, with a small ΔE", () => {
    const white = catalogue('perler').colors.find((c) => c.name === 'White');
    if (!white) throw new Error('Perler White missing');
    const [best, ...rest] = findSubstitutes(white, catalogue('hama-midi'));
    expect(best.color.code).toBe('H01');
    expect(best.color.name).toBe('White');
    // The two whites differ slightly (Hama's is a touch bluer): about ΔE 3.
    expect(best.deltaE).toBeLessThan(4);
    expect(best.quality).toBe('Close');
    expect(best.sameFinish).toBe(true);
    expect(rest).toHaveLength(2);
    expect(rest[0].deltaE).toBeGreaterThanOrEqual(best.deltaE);
    expect(rest[1].deltaE).toBeGreaterThanOrEqual(rest[0].deltaE);
  });

  it('returns as many as asked for, closest first', () => {
    const red = { rgb: { r: 200, g: 30, b: 40 } };
    const five = findSubstitutes(red, catalogue('artkal-s'), { count: 5 });
    expect(five).toHaveLength(5);
    expect(five.map((s) => s.deltaE)).toEqual([...five.map((s) => s.deltaE)].sort((a, b) => a - b));
    expect(findSubstitutes(red, catalogue('artkal-s'), { count: 0 })).toEqual([]);
  });

  it('suggests only beads of the same finish unless told otherwise', () => {
    const hama = catalogue('hama-midi');
    const glow = hama.colors.find((c) => c.finish === 'glow');
    if (!glow) throw new Error('no Hama glow bead');
    const artkal = catalogue('artkal-s');
    const sameFinish = findSubstitutes(glow, artkal, { count: 3 });
    expect(sameFinish.every((s) => s.color.finish === 'glow' && s.sameFinish)).toBe(true);

    // A solid colour never gets a translucent or glow suggestion by default.
    const solids = findSubstitutes({ rgb: { r: 250, g: 250, b: 250 } }, hama, { count: 20 });
    expect(solids.every((s) => s.color.finish === 'solid')).toBe(true);

    const any = findSubstitutes(glow, artkal, { count: 3, sameFinish: false });
    expect(any.some((s) => s.color.finish !== 'glow')).toBe(true);
    expect(any[0].deltaE).toBeLessThanOrEqual(sameFinish[0].deltaE);
  });

  it('falls back to any finish when the line has none of that finish, and says so', () => {
    const glow = catalogue('hama-midi').colors.find((c) => c.finish === 'glow');
    if (!glow) throw new Error('no Hama glow bead');
    const [best] = findSubstitutes(glow, catalogue('perler'));
    expect(best).toBeDefined();
    expect(best.sameFinish).toBe(false);
  });

  it('breaks ties by the target catalogue order', () => {
    const line = testLine([
      bead('B', '#808080'),
      bead('A', '#808080'),
      bead('C', '#FFFFFF'),
      bead('D', '#808080'),
    ]);
    const grey = { rgb: { r: 128, g: 128, b: 128 } };
    expect(findSubstitutes(grey, line, { count: 4 }).map((s) => s.color.code)).toEqual([
      'B',
      'A',
      'D',
      'C',
    ]);
  });

  it('works for custom colours without Lab values', () => {
    const [best] = findSubstitutes({ rgb: { r: 0, g: 0, b: 0 } }, catalogue('perler'));
    expect(best.color.name).toMatch(/black/i);
  });
});

describe('compatibleCatalogues', () => {
  it('pairs standard lines with standard lines only', () => {
    expect(compatibleCatalogues(catalogue('perler')).map((c) => c.id)).toEqual([
      'hama-midi',
      'artkal-s',
      'nabbi',
    ]);
  });

  it('pairs mini lines with mini lines only', () => {
    expect(compatibleCatalogues(catalogue('perler-mini')).map((c) => c.id)).toEqual([
      'hama-mini',
      'artkal-c',
    ]);
    for (const line of BEAD_CATALOGUES) {
      for (const other of compatibleCatalogues(line)) {
        expect(other.id).not.toBe(line.id);
        expect(beadSizeClass(other)).toBe(beadSizeClass(line));
      }
    }
  });
});

describe('convertPattern', () => {
  it('maps each colour to its closest bead and reports merges', () => {
    const line = testLine([bead('W', '#FFFFFF'), bead('K', '#000000'), bead('R', '#FF0000')]);
    const conversion = convertPattern(
      [
        { rgb: { r: 10, g: 10, b: 10 } },
        { rgb: { r: 250, g: 250, b: 250 } },
        { rgb: { r: 0, g: 0, b: 0 } },
        { rgb: { r: 240, g: 240, b: 240 } },
      ],
      line,
    );
    expect(conversion.palette.map((c) => c.code)).toEqual(['K', 'W']);
    expect(conversion.steps.map((s) => s.to)).toEqual([0, 1, 0, 1]);
    expect(conversion.merges.map((m) => [m.color.code, m.from])).toEqual([
      ['K', [0, 2]],
      ['W', [1, 3]],
    ]);
    expect(conversion.maxDeltaE).toBeGreaterThan(0);
    expect(conversion.averageDeltaE).toBeLessThanOrEqual(conversion.maxDeltaE);
  });

  it('keeps distinct colours apart and handles an empty palette', () => {
    const perler = catalogue('perler');
    const solids = perler.colors.filter((c) => c.finish === 'solid').slice(0, 5);
    const conversion = convertPattern(solids, perler);
    expect(conversion.palette).toEqual(solids);
    expect(conversion.merges).toEqual([]);
    expect(conversion.maxDeltaE).toBe(0);
    expect(convertPattern([], perler)).toEqual({
      steps: [],
      palette: [],
      merges: [],
      averageDeltaE: 0,
      maxDeltaE: 0,
    });
  });

  it('is deterministic', () => {
    const palette = catalogue('artkal-s').colors.slice(0, 40);
    const a = convertPattern(palette, catalogue('nabbi'));
    const b = convertPattern(palette, catalogue('nabbi'));
    expect(a).toEqual(b);
    expect(a.merges.length).toBeGreaterThan(0);
  });
});
