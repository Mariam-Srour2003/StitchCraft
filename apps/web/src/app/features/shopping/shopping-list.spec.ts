import { findBeadCatalogue, findDmcByCode } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import {
  buildShoppingList,
  coveredByStash,
  orderListText,
  shoppingListText,
  stashEntryForLine,
} from './shopping-list';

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
  it('keeps a colour-set colour apart from the DMC thread with the same code in the stash', () => {
    const own = {
      ...black,
      brand: 'Shelf yarn',
      colorSet: { id: 'set-1', name: 'Shelf yarn' },
    };
    const p = pattern('A', 'cross_stitch', [0, 3]);
    p.palette = [...p.palette, { index: 3, symbol: 'D', color: own }];
    const list = buildShoppingList([p], (key) => (key === '310' ? 9 : 0));
    const keys = list.threads.map((l) => l.key);
    expect(keys).toEqual(expect.arrayContaining(['310', 'set:set-1 310']));
    expect(list.threads.find((l) => l.key === '310')?.owned).toBe(9);
    expect(list.threads.find((l) => l.key === 'set:set-1 310')?.owned).toBe(0);
  });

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
      (_key, kind) => (kind === 'drill' ? 1 : 99),
    );
    // Owned drills are kept apart from owned floss of the same code (#62).
    expect(list.drills[0]).toMatchObject({ key: '321', count: 300, needed: 2, owned: 1, toBuy: 1 });
    expect(list.drills[0].stashKind).toBe('drill');
    expect(list.paints[0]).toMatchObject({ owned: 0, stashKind: null });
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

  it('lists needlepoint yarn in yards, summed across meshes before rounding', () => {
    const canvas = (name: string, cells: number, meshCount: number): Pattern => ({
      ...pattern(name, 'needlepoint', Array(cells).fill(0)),
      meta: { createdFrom: 'blank', meshCount },
    });
    // 169 on 13-mesh = 1 sq in -> 1.65 yd; 100 on 10-mesh = 1 sq in -> 1.65 yd; 3.3 -> 4
    const list = buildShoppingList([canvas('a', 169, 13), canvas('b', 100, 10)], (_k, kind) =>
      kind === 'canvas-yarn' ? 1 : 5,
    );
    expect(list.threads).toEqual([]);
    expect(list.canvasYarn.map((l) => [l.key, l.count, l.needed, l.owned, l.toBuy])).toEqual([
      ['310', 269, 4, 1, 3],
    ]);
    expect(shoppingListText(list)).toContain('DMC 310 Black × 3 yd'); // 4 needed, 1 owned
  });

  it('lists latch-hook yarn in packs of 320 with 5% spare, apart from floss', () => {
    const list = buildShoppingList(
      [pattern('rug', 'latch_hook', Array(305).fill(0)), pattern('rug 2', 'latch_hook', [1])],
      () => 0,
    );
    expect(list.threads).toEqual([]);
    expect(list.beads).toEqual([]);
    expect(list.rugYarn.map((l) => [l.key, l.count, l.needed])).toEqual([
      ['310', 305, 2],
      ['321', 1, 1],
    ]);
    expect(shoppingListText(list)).toContain('Latch-hook yarn (packs of 320');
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

  it('puts mosaic tiles under tiles, per tile size, in sheets with 10% spare', () => {
    const tiles = (name: string, cells: number, tileSizeMm?: number): Pattern => ({
      ...pattern(name, 'mosaic', Array(cells).fill(0)),
      meta: { createdFrom: 'blank', tileSizeMm },
    });
    const list = buildShoppingList(
      [tiles('a', 100, 20), tiles('b', 104), tiles('c', 10, 10)],
      () => 0,
    );
    expect(list.threads).toEqual([]);
    expect(list.tiles.map((l) => [l.key, l.count, l.needed, l.toBuy, l.sizeLabel])).toEqual([
      // 204 tiles of 20 mm + 10% = 225 -> exactly one 15 x 15 sheet
      ['20 mm 310', 204, 1, 1, '20 mm'],
      ['10 mm 310', 10, 1, 1, '10 mm'],
    ]);
    expect(list.tiles[0].detail).toBe('225 tiles with 10% spare; sheets of 225');
    expect(shoppingListText(list)).toContain('- 20 mm DMC 310 Black × 1 sheet');
  });

  it('puts quilt fabric under fabric, with yardage and a cutting line', () => {
    const quilt = (name: string, cells: number, quiltSquareIn?: number): Pattern => ({
      ...pattern(name, 'pixel_quilt', Array(cells).fill(0)),
      meta: { createdFrom: 'blank', quiltSquareIn },
    });
    // Same fabric and size across two quilts is cut together: 30 + 16 = 46 squares.
    const list = buildShoppingList([quilt('a', 30), quilt('b', 16, 2)], () => 0);
    expect(list.fabric).toHaveLength(1);
    expect(list.fabric[0]).toMatchObject({
      key: '2" 310',
      count: 46,
      needed: 0.25,
      toBuy: 0.25,
      sizeLabel: '2"',
      detail: 'cut 3 strips 2½" × WOF, subcut 46 squares',
      patterns: ['a', 'b'],
    });
    expect(shoppingListText(list)).toContain(
      '- DMC 310 Black, 2" squares: ¼ yd - cut 3 strips 2½" × WOF, subcut 46 squares',
    );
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

  it('weighs seed beads for bead weaving: summed across patterns, 5% spare, rounded up grams', () => {
    const weave = (name: string, cells: number): Pattern => ({
      ...pattern(name, 'bead_weaving', Array(cells).fill(0)),
      meta: { createdFrom: 'blank', beadStitch: 'peyote' },
    });
    const list = buildShoppingList([weave('a', 600), weave('b', 400)], () => 0);
    expect(list.threads).toEqual([]);
    expect(list.beads).toEqual([]);
    // 1,000 beads + 5% = 1,050 at 200 a gram = 5.25 -> 6 g
    expect(list.seedBeads.map((l) => [l.key, l.count, l.needed])).toEqual([['310', 1000, 6]]);
    expect(shoppingListText(list)).toContain('- DMC 310 Black: 1000 beads, 6 g');
  });
});

describe('orderListText', () => {
  const beadPattern = (beadCatalogueId: string, code: string, cells: number): Pattern => {
    const color = findBeadCatalogue(beadCatalogueId)!.colors.find((c) => c.code === code)!;
    return {
      ...pattern(beadCatalogueId, 'fuse_bead', Array(cells).fill(0)),
      palette: [{ index: 0, symbol: 'A', color }],
      meta: { createdFrom: 'blank', beadCatalogueId },
    };
  };

  it('cross-stitch: brand, code, name and skeins; custom colors skipped', () => {
    const list = buildShoppingList(
      [pattern('A', 'cross_stitch', new Array(3000).fill(0).concat([1, 2]))],
      () => 0,
      {
        strands: 2,
      },
    );
    expect(orderListText(list)).toBe('DMC 310 Black, 2 skeins\nDMC 321 Red, 1 skein\n');
  });

  it('diamond painting: drills in bags', () => {
    const list = buildShoppingList([pattern('D', 'diamond', new Array(300).fill(1))], () => 0);
    expect(orderListText(list)).toBe('DMC diamond drill 321 Red, 2 bags\n');
    expect(list.drills[0].shopItem).toEqual({ brand: 'dmc-drill', code: '321', name: 'Red' });
  });

  it('diamond painting: keeps square and round drills apart', () => {
    const square = pattern('S', 'diamond', new Array(150).fill(1));
    const round = {
      ...pattern('R', 'diamond', new Array(150).fill(1)),
      meta: { createdFrom: 'blank' as const, drillShape: 'round' as const },
    };
    const owned = jest.fn().mockReturnValue(0);
    const list = buildShoppingList([square, round], owned);
    expect(list.drills.map((l) => [l.key, l.drillShape, l.count])).toEqual([
      ['321', 'square', 150],
      ['round 321', 'round', 150],
    ]);
    // Square drills keep the plain code, so a stash saved before shapes still counts.
    expect(owned).toHaveBeenCalledWith('321', expect.anything());
    expect(orderListText(list)).toBe(
      'DMC diamond drill 321 Red, 1 bag\nDMC diamond drill 321 Red (round drills), 1 bag\n',
    );
    expect(shoppingListText(list)).toContain('- DMC 321 (round) Red × 1');
  });

  it('fuse beads: bead line, code and packs; brand from the catalogue', () => {
    const list = buildShoppingList(
      [beadPattern('hama-midi', 'H18', 1200), beadPattern('artkal-s', 'S01', 10)],
      () => 0,
    );
    const text = orderListText(list);
    expect(text).toContain('Hama Midi H18 Black, 2 packs\n');
    expect(text).toContain('Artkal S S01 White, 1 pack\n');
    expect(list.beads.map((l) => l.shopItem)).toEqual([
      { brand: 'hama', code: 'H18', name: 'Black', catalogueId: 'hama-midi' },
      { brand: 'artkal', code: 'S01', name: 'White', catalogueId: 'artkal-s' },
    ]);
  });

  it('paint by number has nothing to order by code', () => {
    const list = buildShoppingList([pattern('P', 'color_by_number', [0, 1])], () => 0);
    expect(list.paints.every((l) => l.shopItem === null)).toBe(true);
    expect(orderListText(list)).toBe('');
  });

  it('leaves out what the stash covers unless asked, and lists the rest net of it', () => {
    const p = pattern('A', 'cross_stitch', new Array(3000).fill(0).concat([1]));
    const list = buildShoppingList([p], (code) => (code === '321' ? 1 : code === '310' ? 1 : 0), {
      strands: 2,
    });
    const byKey = Object.fromEntries(list.threads.map((l) => [l.key, l]));
    expect(coveredByStash(byKey['321'])).toBe(true);
    expect(coveredByStash(byKey['310'])).toBe(false);
    expect(orderListText(list)).toBe('DMC 310 Black, 1 skein\n');
    expect(orderListText(list, { includeCovered: true })).toBe(
      'DMC 310 Black, 2 skeins\nDMC 321 Red, 1 skein\n',
    );
  });

  it('subtracts owned quilt fabric to the eighth of a yard (#62)', () => {
    const quilt: Pattern = {
      ...pattern('Q', 'pixel_quilt', Array(46).fill(0)),
      meta: { createdFrom: 'blank', quiltSquareIn: 2 },
    };
    const list = buildShoppingList([quilt], (_key, kind) => (kind === 'fabric' ? 0.125 : 0));
    expect(list.fabric[0]).toMatchObject({ needed: 0.25, owned: 0.125, toBuy: 0.125 });
  });
});

describe('stashEntryForLine', () => {
  it('keeps floss by DMC code, beads by line and code, and nothing for yarn', () => {
    const hama = findBeadCatalogue('hama-midi')!;
    const white = hama.colors.find((c) => c.code === 'H01')!;
    const beadPattern: Pattern = {
      ...pattern('B', 'fuse_bead', [0]),
      palette: [{ index: 0, symbol: 'A', color: white }],
      meta: { createdFrom: 'blank', beadCatalogueId: 'hama-midi' },
    };
    const list = buildShoppingList(
      [pattern('A', 'cross_stitch', [0]), beadPattern, pattern('K', 'knit_colorwork', [0])],
      () => 0,
    );
    expect(stashEntryForLine(list.threads[0], 2)).toMatchObject({
      kind: 'thread',
      key: '310',
      label: '310 Black',
      quantity: 2,
    });
    expect(stashEntryForLine(list.beads[0], 1)).toMatchObject({
      kind: 'bead',
      key: list.beads[0].key,
      label: `${list.beads[0].key} ${white.name}`,
    });
    expect(stashEntryForLine(list.yarns[0], 1)).toBeNull();
  });
});
