import { findBeadCatalogue, findDmcByCode } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildShoppingList, shoppingListText } from './shopping-list';

const black = findDmcByCode('310')!;
const red = findDmcByCode('321')!;

function pattern(
  name: string,
  type: Pattern['type'],
  row: (number | null)[],
  fabricCount = 14,
): Pattern {
  return {
    id: name,
    projectId: 'p',
    name,
    type,
    width: row.length,
    height: 1,
    palette: [
      { index: 0, symbol: 'A', color: black },
      { index: 1, symbol: 'B', color: red },
      {
        index: 2,
        symbol: 'C',
        color: { hex: '#ABCDEF', rgb: { r: 171, g: 205, b: 239 }, label: 'Sky' },
      },
    ],
    grid: encodeGrid([row]),
    meta: { createdFrom: 'blank', fabricCount },
    createdAt: '',
    updatedAt: '',
  };
}

describe('buildShoppingList', () => {
  it('merges the same thread across patterns and rounds up once', () => {
    // 1000 stitches each is ~0.53 of a skein: two patterns need 2 skeins total only if summed > 1.
    const a = pattern('A', 'cross_stitch', new Array(1000).fill(0));
    const b = pattern('B', 'cross_stitch', new Array(800).fill(0));
    const list = buildShoppingList([a, b], () => 0, { strands: 2 });
    expect(list.threads).toHaveLength(1);
    expect(list.threads[0]).toMatchObject({
      key: '310',
      count: 1800,
      needed: 1,
      patterns: ['A', 'B'],
    });
  });

  it('subtracts the stash and never asks to buy a negative amount', () => {
    const list = buildShoppingList([pattern('A', 'cross_stitch', [0, 1, 2])], (code) =>
      code === '310' ? 5 : 0,
    );
    const byKey = Object.fromEntries(list.threads.map((l) => [l.key, l]));
    expect(byKey['310']).toMatchObject({ needed: 1, owned: 5, toBuy: 0 });
    expect(byKey['321']).toMatchObject({ needed: 1, owned: 0, toBuy: 1 });
    expect(byKey['#abcdef'].label).toBe('Sky');
  });

  it('puts diamond patterns under drills (bags) and paint-by-number under paints', () => {
    const list = buildShoppingList(
      [pattern('D', 'diamond', new Array(300).fill(1)), pattern('P', 'color_by_number', [0])],
      () => 99,
    );
    expect(list.drills[0]).toMatchObject({ key: '321', count: 300, needed: 2, owned: 0, toBuy: 2 });
    expect(list.paints[0]).toMatchObject({ key: '310', needed: 0 });
    expect(list.threads).toEqual([]);
  });

  it('puts fuse beads under beads, per bead line, in packs of 1,000', () => {
    const hama = findBeadCatalogue('hama-midi')!;
    const white = hama.colors.find((c) => c.code === 'H01')!;
    const beads = (name: string, beadCatalogueId: string, cells: number): Pattern => ({
      ...pattern(name, 'fuse_bead', Array(cells).fill(0)),
      palette: [{ index: 0, symbol: 'A', color: white }],
      meta: { createdFrom: 'blank', beadCatalogueId },
    });
    const list = buildShoppingList(
      [beads('a', 'hama-midi', 600), beads('b', 'hama-midi', 400), beads('c', 'hama-mini', 10)],
      () => 0,
    );
    expect(list.threads).toEqual([]);
    expect(list.paints).toEqual([]);
    expect(list.beads.map((l) => [l.key, l.count, l.needed])).toEqual([
      ['Hama Midi H01', 1000, 2], // 1000 + 5% spare -> 2 packs
      ['Hama Mini H01', 10, 1],
    ]);
    expect(shoppingListText(list)).toContain('- Hama Midi H01 White × 2');
  });

  it('lists knitting yarn by colour with stitch counts and no quantity estimate', () => {
    const list = buildShoppingList(
      [
        pattern('Yoke', 'knit_colorwork', [0, 0, 1, 2]),
        pattern('Hat', 'knit_colorwork', [0, 1]),
        pattern('Sampler', 'cross_stitch', [0]),
      ],
      () => 5,
    );
    expect(list.yarns.map((l) => [l.key, l.count, l.needed, l.toBuy])).toEqual([
      ['310', 3, 0, 0],
      ['321', 2, 0, 0],
      ['#abcdef', 1, 0, 0],
    ]);
    expect(list.yarns[0].patterns).toEqual(['Yoke', 'Hat']);
    // Knitting doesn't use up floss from the thread stash.
    expect(list.threads.map((l) => [l.key, l.count])).toEqual([['310', 1]]);
    const text = shoppingListText(list);
    expect(text).toContain('Yarn colours (DMC as a colour reference, choose any yarn):');
    expect(text).toContain('- DMC 310 Black, 3 stitches');
  });

  it('lists crochet yarn and filet thread with what each count is, no yardage', () => {
    const list = buildShoppingList(
      [
        pattern('Blanket', 'crochet_c2c', [0, 0, 1]),
        pattern('Basket', 'crochet_tapestry', [0, 1, 1, 1]),
        pattern('Doily', 'crochet_filet', [0, null, 0]),
        pattern('Hat', 'knit_colorwork', [0]),
      ],
      () => 5,
    );
    expect(list.threads).toEqual([]);
    const black = list.yarns.find((l) => l.key === '310');
    expect(black).toMatchObject({ count: 6, needed: 0, toBuy: 0 });
    expect(black?.amounts).toEqual([
      { label: 'tiles', count: 2 },
      { label: 'stitches', count: 2 },
      { label: 'filled blocks', count: 2 },
    ]);
    expect(black?.patterns).toEqual(['Blanket', 'Basket', 'Doily', 'Hat']);
    const text = shoppingListText(list);
    expect(text).toContain('- DMC 310 Black, 2 tiles, 2 stitches, 2 filled blocks');
    expect(text).toContain('- DMC 321 Red, 3 stitches, 1 tile');
    expect(text).not.toMatch(/yard|metre|meter|skein/i);
  });

  it('formats a plain-text list', () => {
    const list = buildShoppingList([pattern('A', 'cross_stitch', [1])], () => 0);
    expect(shoppingListText(list)).toContain('DMC 321 Red × 1');
    expect(shoppingListText(buildShoppingList([], () => 0))).toBe('Nothing to buy.\n');
  });

  it('counts backstitch thread, including colors used only for lines', () => {
    const p = pattern('A', 'cross_stitch', [0]);
    p.meta.backstitches = [{ x1: 0, y1: 0, x2: 1, y2: 1, paletteIndex: 1 }];
    const list = buildShoppingList([p], () => 0);
    const red = list.threads.find((l) => l.key === '321');
    expect(red).toMatchObject({ count: 0, needed: 1, toBuy: 1 });
  });
});
