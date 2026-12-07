import type { DmcColor } from './color.model';
import { catalogueLabel, sameCatalogueColor } from './color.model';

const base = { rgb: { r: 0, g: 0, b: 0 }, lab: { l: 0, a: 0, b: 0 } };
const dmc = (code: string, name = 'x'): DmcColor => ({ ...base, code, name, hex: '#000000' });
const fromSet = (code: string, name: string, setId = 's1', setName = 'My yarn'): DmcColor => ({
  ...base,
  code,
  name,
  hex: '#112233',
  brand: setName,
  colorSet: { id: setId, name: setName },
});

describe('catalogueLabel', () => {
  it('names DMC, bead and custom colours', () => {
    expect(catalogueLabel(dmc('310', 'Black'))).toBe('DMC 310 — Black');
    expect(catalogueLabel({ ...dmc('H01', 'White'), brand: 'Hama' })).toBe('Hama H01 — White');
    expect(catalogueLabel({ hex: '#123456', rgb: base.rgb })).toBe('#123456');
  });

  it('names a colour-set colour after its set, with or without a code', () => {
    expect(catalogueLabel(fromSet('12', 'Moss'))).toBe('My yarn 12 — Moss');
    expect(catalogueLabel(fromSet('', 'Moss'))).toBe('My yarn — Moss');
  });
});

describe('sameCatalogueColor', () => {
  it('compares DMC and bead colours by maker and code', () => {
    expect(sameCatalogueColor(dmc('310'), dmc('310'))).toBe(true);
    expect(sameCatalogueColor(dmc('310'), dmc('311'))).toBe(false);
    expect(sameCatalogueColor(dmc('1'), { ...dmc('1'), brand: 'Perler' })).toBe(false);
  });

  it('never takes a set colour for a DMC thread with the same code', () => {
    expect(sameCatalogueColor(dmc('310'), fromSet('310', 'Black'))).toBe(false);
  });

  it('compares set colours by set and code, or by name and hex without a code', () => {
    expect(sameCatalogueColor(fromSet('1', 'A'), fromSet('1', 'B'))).toBe(true);
    expect(sameCatalogueColor(fromSet('1', 'A'), fromSet('1', 'A', 's2'))).toBe(false);
    expect(sameCatalogueColor(fromSet('', 'Moss'), fromSet('', 'Moss'))).toBe(true);
    expect(sameCatalogueColor(fromSet('', 'Moss'), fromSet('', 'Fern'))).toBe(false);
  });
});
