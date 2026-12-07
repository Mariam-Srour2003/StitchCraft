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

  it('puts mosaic tiles under tiles, per tile size, in sheets with 10% spare', () => {
    const tiles = (name: string, cells: number, tileSizeMm?: number): Pattern => ({
      ...pattern(name, 'mosaic', Array(cells).fill(0)),
      meta: { createdFrom: 'blank', tileSizeMm },
    });
    const list = buildShoppingList(
      [tiles('a', 100, 20), tiles('b', 104), tiles('c', 10, 10)],
      () => 99,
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
      '- DMC 310 Black, 2" squares: 1/4 yd - cut 3 strips 2½" × WOF, subcut 46 squares',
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
});
