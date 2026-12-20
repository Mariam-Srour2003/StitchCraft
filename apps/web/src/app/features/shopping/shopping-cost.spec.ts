import type { ShoppingLine, ShoppingList } from './shopping-list';
import {
  defaultCurrency,
  formatMoney,
  priceKeyFor,
  shoppingCost,
  validCurrency,
} from './shopping-cost';

const line = (partial: Partial<ShoppingLine>): ShoppingLine =>
  ({ key: 'k', toBuy: 0, stashKind: 'thread', ...partial }) as ShoppingLine;

const emptyList = (): ShoppingList =>
  ({
    threads: [],
    drills: [],
    beads: [],
    seedBeads: [],
    paints: [],
    yarns: [],
    canvasYarn: [],
    rugYarn: [],
    tiles: [],
    fabric: [],
  }) as unknown as ShoppingList;

describe('shoppingCost', () => {
  it('totals what is left to buy at the unit prices entered', () => {
    const list = emptyList();
    list.threads = [line({ toBuy: 3 }), line({ toBuy: 1 }), line({ toBuy: 0 })];
    list.beads = [line({ stashKind: 'bead', toBuy: 2 })];
    const cost = shoppingCost(list, { thread: 0.99, bead: 4.5 });
    expect(cost.rows).toEqual([
      { key: 'thread', label: 'Embroidery floss', unit: 'skein', units: 4, cost: 3.96 },
      { key: 'bead', label: 'Fuse beads', unit: 'pack', units: 2, cost: 9 },
    ]);
    expect(cost.total).toBe(12.96);
    expect(cost.complete).toBe(true);
  });

  it('lists unpriced materials, leaving them out of the total', () => {
    const list = emptyList();
    list.threads = [line({ toBuy: 2 })];
    list.drills = [line({ stashKind: 'drill', toBuy: 5 })];
    const cost = shoppingCost(list, { thread: 1 });
    expect(cost.rows.map((r) => [r.key, r.cost])).toEqual([
      ['thread', 2],
      ['drill', null],
    ]);
    expect(cost.total).toBe(2);
    expect(cost.complete).toBe(false);
  });

  it('prices mosaic pieces per their own unit, and skips yarn and paint', () => {
    const list = emptyList();
    list.tiles = [
      line({ stashKind: 'tile', toBuy: 2, neededUnit: ['sheet', 'sheets'] }),
      line({ stashKind: 'tile', toBuy: 1, neededUnit: ['gross', 'gross'] }),
    ];
    list.yarns = [line({ stashKind: null, toBuy: 0 })];
    const cost = shoppingCost(list, { 'tile:sheets': 6, 'tile:gross': 3.25 });
    expect(cost.rows.map((r) => [r.key, r.unit, r.cost])).toEqual([
      ['tile:sheets', 'sheet', 12],
      ['tile:gross', 'gross', 3.25],
    ]);
    expect(priceKeyFor(line({ stashKind: null }))).toBeNull();
  });

  it('prices fabric by the yard, eighths included', () => {
    const list = emptyList();
    list.fabric = [
      line({ stashKind: 'fabric', toBuy: 0.375 }),
      line({ stashKind: 'fabric', toBuy: 0.25 }),
    ];
    expect(shoppingCost(list, { fabric: 12 }).rows[0]).toMatchObject({ units: 0.625, cost: 7.5 });
  });
});

describe('currencies', () => {
  it('guesses from the shop region and checks codes', () => {
    expect(defaultCurrency('UK')).toBe('GBP');
    expect(defaultCurrency('EU')).toBe('EUR');
    expect(defaultCurrency('Worldwide')).toBe('USD');
    expect(validCurrency(' lbp ')).toBe('LBP');
    expect(validCurrency('dollars')).toBeNull();
    expect(formatMoney(12.5, 'USD', 'en-US')).toBe('$12.50');
  });
});
