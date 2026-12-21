import type { PaletteEntry } from '@hobbygrid/types';

import { findDmcByCode } from '../dmc';
import { dmcCodeOf, OxsError, readOxs, writeOxs } from './oxs';

const black = findDmcByCode('310')!;
const red = findDmcByCode('321')!;
const palette: PaletteEntry[] = [
  { index: 0, color: black, symbol: '×' },
  {
    index: 1,
    color: { hex: '#12AB34', rgb: { r: 18, g: 171, b: 52 }, label: 'Shelf "green" & co' },
    symbol: '●',
  },
  { index: 2, color: red, symbol: '▲' },
];

/** A file as WinStitch-style writers make it: 0-based, padded DMC numbers, extra sections. */
const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<chart>
<format comments01="Open Cross Stitch" />
<properties oxsversion="1.0" software="MacStitch" software_version="12" chartheight="3" chartwidth="4"
  charttitle="Tiny heart" author="" copyright="" instructions="" stitchesperinch="16" stitchesperinch_y="16" palettecount="2" />
<palette>
<palette_item index="0" number="cloth" name="cloth" color="FFFFFF" printcolor="FFFFFF" />
<palette_item index="1" number="DMC      321" name="Red" color="C72B3B" printcolor="C72B3B" />
<palette_item index='2' number="Anchor 403" name="Black &amp; white" color="1E1108" />
</palette>
<fullstitches>
<stitch x="0" y="0" palindex="1" />
<stitch x="3" y="0" palindex="1" />
<stitch x="1" y="1" palindex="2" marked="true" />
<stitch x="9" y="9" palindex="1" />
<stitch x="2" y="2" palindex="7" />
</fullstitches>
<partstitches>
<partstitch x="2" y="1" palindex1="1" palindex2="2" direction="1" />
</partstitches>
<backstitches>
<backstitch x1="0" y1="0" x2="4" y2="3" palindex="2" objecttype="backstitch" sequence="0" />
<backstitch x1="0.5" y1="0" x2="2" y2="1" palindex="2" objecttype="backstitch" sequence="1" />
<backstitch x1="1" y1="1" x2="2" y2="2" palindex="1" objecttype="daisy" sequence="2" />
</backstitches>
<ornaments_inc_knots_and_beads>
<object x1="1.5" y1="1.5" palindex="1" objecttype="knot" />
</ornaments_inc_knots_and_beads>
<commentboxes />
</chart>`;

describe('readOxs', () => {
  it('reads size, palette, full stitches and backstitches, and counts what it skips', () => {
    const chart = readOxs(SAMPLE);
    expect(chart).toMatchObject({ title: 'Tiny heart', width: 4, height: 3, stitchesPerInch: 16 });
    expect(chart.colors).toEqual([
      { number: 'DMC 321', name: 'Red', hex: '#C72B3B' },
      { number: 'Anchor 403', name: 'Black & white', hex: '#1E1108' },
    ]);
    expect(chart.grid).toEqual([
      [0, null, null, 0],
      [null, 1, null, null],
      [null, null, null, null], // palindex 7 doesn't exist; (9, 9) is off the chart
    ]);
    expect(chart.backstitches).toEqual([{ x1: 0, y1: 0, x2: 4, y2: 3, paletteIndex: 1 }]);
    expect(chart.skipped).toEqual({ partStitches: 1, ornaments: 1, backstitches: 2 });
  });

  it('reads files that count from 1, like padded exports', () => {
    const oneBased = `<chart><properties chartwidth="2" chartheight="2" />
      <palette><palette_item index="1" number="DMC 310" name="Black" color="000000" /></palette>
      <fullstitches><stitch x="1" y="1" palindex="1" /><stitch x="2" y="2" palindex="1" /></fullstitches>
      <backstitches><backstitch /></backstitches></chart>`;
    const chart = readOxs(oneBased);
    expect(chart.grid).toEqual([
      [0, null],
      [null, 0],
    ]);
    expect(chart.skipped.backstitches).toBe(0); // an empty placeholder isn't a stitch
  });

  it('works out the size from the stitches when the file leaves it out', () => {
    const chart = readOxs(
      '<chart><palette><palette_item index="1" color="000000"/></palette><fullstitches><stitch x="4" y="1" palindex="1"/></fullstitches></chart>',
    );
    expect([chart.width, chart.height]).toEqual([5, 2]);
  });

  it('refuses files that are not charts or are too big, with a translatable message', () => {
    expect(() => readOxs('<html></html>')).toThrow(OxsError);
    expect(() => readOxs('<chart></chart>')).toThrow('no size and no stitches');
    try {
      readOxs('<chart><properties chartwidth="600" chartheight="20" /></chart>');
      fail('expected an error');
    } catch (error) {
      expect((error as OxsError).message).toBe(
        'The chart is 600 × 20; the largest Hobbygrid opens is 500 × 500.',
      );
      expect((error as OxsError).text.params).toEqual({ w: 600, h: 20, max: 500 });
    }
  });
});

describe('writeOxs', () => {
  const grid = [
    [0, null, 2],
    [1, -1, 0],
  ];
  const backstitches = [{ x1: 0, y1: 0, x2: 3, y2: 2, paletteIndex: 2 }];

  it('writes a chart that reads back the same', () => {
    const xml = writeOxs({
      title: 'Mine',
      width: 3,
      height: 2,
      palette,
      grid,
      backstitches,
      fabricCount: 18,
    });
    const chart = readOxs(xml);
    expect(chart).toMatchObject({ title: 'Mine', width: 3, height: 2, stitchesPerInch: 18 });
    expect(chart.grid).toEqual([
      [0, null, 2],
      [1, null, 0],
    ]);
    expect(chart.backstitches).toEqual(backstitches);
    expect(chart.colors.map((c) => c.number)).toEqual(['DMC 310', 'Shelf "green" & co', 'DMC 321']);
    expect(chart.colors[1].hex).toBe('#12AB34');
  });

  it('takes rows as typed arrays, with -1 for empty cells', () => {
    const rows = [Int16Array.from([0, -1]), Int16Array.from([-1, 2])];
    const chart = readOxs(writeOxs({ title: 't', width: 2, height: 2, palette, grid: rows }));
    expect(chart.grid).toEqual([
      [0, null],
      [null, 2],
    ]);
  });

  it('starts the palette with the cloth and escapes text', () => {
    const xml = writeOxs({ title: 'A <b> & "c"', width: 3, height: 2, palette, grid });
    expect(xml).toContain('<palette_item index="0" number="cloth"');
    expect(xml).toContain('charttitle="A &lt;b&gt; &amp; &quot;c&quot;"');
    expect(xml).toContain('<stitch x="2" y="0" palindex="3" />');
    expect(xml).not.toContain('palindex="0"');
  });
});

describe('dmcCodeOf', () => {
  it.each([
    ['DMC 310', '310'],
    ['DMC      B5200', 'B5200'],
    ['dmc ecru', 'ecru'],
    ['310', '310'],
    ['Anchor 403', null],
    ['B5200', null],
    ['Shelf green', null],
  ])('%s → %s', (number, code) => expect(dmcCodeOf(number)).toBe(code));
});
