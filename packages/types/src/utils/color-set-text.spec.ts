import { MAX_COLOR_SET_COLORS } from '../models/color-set.model';
import { colorSetToCsv, normalizeHex, parseColorSetText } from './color-set-text';

describe('normalizeHex', () => {
  it('upper-cases and adds the #', () => {
    expect(normalizeHex('#87ceeb')).toBe('#87CEEB');
    expect(normalizeHex('87ceeb')).toBe('#87CEEB');
    expect(normalizeHex('  #87CEEB ')).toBe('#87CEEB');
  });

  it('expands the short form, which needs its #', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC');
    expect(normalizeHex('abc')).toBeNull();
    expect(normalizeHex('Bee')).toBeNull();
  });

  it('rejects anything else', () => {
    expect(normalizeHex('')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('#1234567')).toBeNull();
    expect(normalizeHex('#GGGGGG')).toBeNull();
    expect(normalizeHex('red')).toBeNull();
  });
});

describe('parseColorSetText', () => {
  it('reads code,name,hex lines', () => {
    const { colors, errors } = parseColorSetText('H01,White,#F1F1F1\nH02,Cream,#F0E6C8');
    expect(errors).toEqual([]);
    expect(colors).toEqual([
      { code: 'H01', name: 'White', hex: '#F1F1F1' },
      { code: 'H02', name: 'Cream', hex: '#F0E6C8' },
    ]);
  });

  it('reads name,hex lines and hex-only lines (named after the hex)', () => {
    const { colors, errors } = parseColorSetText('Sky blue,#87ceeb\n#ff0000\n00ff00');
    expect(errors).toEqual([]);
    expect(colors).toEqual([
      { name: 'Sky blue', hex: '#87CEEB' },
      { name: '#FF0000', hex: '#FF0000' },
      { name: '#00FF00', hex: '#00FF00' },
    ]);
  });

  it('reads "name #hex" separated only by spaces', () => {
    expect(parseColorSetText('Forest green #228B22').colors).toEqual([
      { name: 'Forest green', hex: '#228B22' },
    ]);
  });

  it('skips blank lines and a header line, handles CRLF and a BOM', () => {
    const text = '﻿code,name,hex\r\n\r\n  \r\nA1,Red,#FF0000\r\n';
    const { colors, errors } = parseColorSetText(text);
    expect(errors).toEqual([]);
    expect(colors).toEqual([{ code: 'A1', name: 'Red', hex: '#FF0000' }]);
  });

  it('accepts tab- and semicolon-separated lines (spreadsheet copies)', () => {
    const { colors, errors } = parseColorSetText('Name\tHex\nRed\t#FF0000\nBlue;#0000FF');
    expect(errors).toEqual([]);
    expect(colors.map((c) => c.name)).toEqual(['Red', 'Blue']);
  });

  it('reads quoted fields with separators and quotes inside', () => {
    const { colors, errors } = parseColorSetText(
      '"12","Red, dark",#880000\n"","Say ""hi""",#FFFFFF',
    );
    expect(errors).toEqual([]);
    expect(colors).toEqual([
      { code: '12', name: 'Red, dark', hex: '#880000' },
      { name: 'Say "hi"', hex: '#FFFFFF' },
    ]);
  });

  it('trims names and codes and treats an empty code as none', () => {
    expect(parseColorSetText('  , Teal ,  #008080 ').colors).toEqual([
      { name: 'Teal', hex: '#008080' },
    ]);
  });

  it('ignores trailing empty columns', () => {
    expect(parseColorSetText('Red,#FF0000,,').colors).toEqual([{ name: 'Red', hex: '#FF0000' }]);
  });

  it('reports bad lines with their line numbers and keeps the good ones', () => {
    const text = [
      'code,name,hex', // 1 header
      'A1,Red,#FF0000', // 2
      'A2,Green,#00FG00', // 3 bad hex
      '', // 4
      'A3,,#0000FF', // 5 no name
      'just words', // 6
      'a,b,c,#FFFFFF', // 7 too many fields
      'A1,Other red,#EE0000', // 8 duplicate code
      '"A4,Open quote,#123456', // 9
      'Blue,#0000FF', // 10
    ].join('\n');
    const { colors, errors } = parseColorSetText(text);
    expect(colors).toEqual([
      { code: 'A1', name: 'Red', hex: '#FF0000' },
      { name: 'Blue', hex: '#0000FF' },
    ]);
    expect(errors.map((e) => e.line)).toEqual([3, 5, 6, 7, 8, 9]);
    expect(errors[0]).toEqual({
      line: 3,
      text: 'A2,Green,#00FG00',
      message: '"#00FG00" is not a hex colour such as #87CEEB.',
    });
    expect(errors[1].message).toMatch(/no name/);
    expect(errors[2].message).toMatch(/Expected a colour/);
    expect(errors[3].message).toMatch(/at most 3 fields/);
    expect(errors[4].message).toBe('Code "A1" is already used on line 2.');
    expect(errors[5].message).toMatch(/quote/);
  });

  it('treats codes as unique regardless of case', () => {
    const { errors } = parseColorSetText('h01,White,#FFFFFF\nH01,Snow,#FFFAFA');
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe(2);
  });

  it('only skips a header on the first line', () => {
    const { errors } = parseColorSetText('Red,#FF0000\nname,hex');
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe(2);
  });

  it('rejects over-long names and codes', () => {
    const { errors } = parseColorSetText(
      `${'x'.repeat(81)},#FFFFFF\n${'c'.repeat(21)},Red,#FF0000`,
    );
    expect(errors.map((e) => e.line)).toEqual([1, 2]);
  });

  it(`stops at ${MAX_COLOR_SET_COLORS} colours and says so`, () => {
    const lines = Array.from({ length: MAX_COLOR_SET_COLORS + 3 }, (_, i) => `C${i},#000000`);
    const { colors, errors } = parseColorSetText(lines.join('\n'));
    expect(colors).toHaveLength(MAX_COLOR_SET_COLORS);
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe(MAX_COLOR_SET_COLORS + 1);
  });

  it('returns nothing for empty text', () => {
    expect(parseColorSetText('')).toEqual({ colors: [], errors: [] });
    expect(parseColorSetText('\n \n')).toEqual({ colors: [], errors: [] });
  });
});

describe('colorSetToCsv', () => {
  it('writes code,name,hex with a header, quoting where needed', () => {
    expect(
      colorSetToCsv([
        { code: 'H01', name: 'White', hex: '#FFFFFF' },
        { name: 'Red, dark', hex: '#880000' },
      ]),
    ).toBe('code,name,hex\r\nH01,White,#FFFFFF\r\n,"Red, dark",#880000\r\n');
  });

  it('round-trips through parseColorSetText', () => {
    const colors = [
      { code: 'H01', name: 'White', hex: '#FFFFFF' },
      { name: 'Say "hi", ok', hex: '#123456' },
    ];
    expect(parseColorSetText(colorSetToCsv(colors))).toEqual({ colors, errors: [] });
  });
});
