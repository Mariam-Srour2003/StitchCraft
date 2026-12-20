import type { StashKind } from '@hobbygrid/types';
import { STASH_KIND_LABELS, STASH_KIND_UNITS } from '@hobbygrid/types';

import type { ShoppingLine, ShoppingList } from './shopping-list';

/** Unit prices the user enters, by price key (see `priceKeyFor`). */
export type UnitPrices = Readonly<Record<string, number>>;

/** One row of the estimate: what is bought in one unit, how many and what it costs. */
export interface CostRow {
  key: string;
  /** "Embroidery floss", "Mosaic pieces". */
  label: string;
  /** "skein", "pad": one unit, as the price is asked for. */
  unit: string;
  units: number;
  /** null until a price is entered. */
  cost: number | null;
}

export interface ShoppingCost {
  rows: CostRow[];
  /** Sum of the rows that have a price. */
  total: number;
  /** Whether every row has a price, so the total is the whole list. */
  complete: boolean;
}

/**
 * Lines are priced per buying unit. Mosaic pieces come in sheets, plates,
 * squares, pads or gross, which cost different amounts, so each unit is
 * priced on its own ("tile:pads"); every other kind has one unit.
 */
export function priceKeyFor(line: Pick<ShoppingLine, 'stashKind' | 'neededUnit'>): string | null {
  if (!line.stashKind) return null;
  if (line.stashKind === 'tile') return `tile:${line.neededUnit?.[1] ?? 'sheets'}`;
  return line.stashKind;
}

function unitFor(key: string): string {
  if (key.startsWith('tile:')) {
    const plural = key.slice(5);
    return plural === 'gross' ? 'gross' : plural.replace(/s$/, '');
  }
  return STASH_KIND_UNITS[key as StashKind]?.[0] ?? 'unit';
}

function labelFor(key: string): string {
  if (key.startsWith('tile:')) return STASH_KIND_LABELS.tile;
  return STASH_KIND_LABELS[key as StashKind] ?? key;
}

/** Every list that is bought by quantity, in shopping-list order. */
function quantityLines(list: ShoppingList): ShoppingLine[] {
  return [
    ...list.threads,
    ...list.drills,
    ...list.beads,
    ...list.seedBeads,
    ...list.canvasYarn,
    ...list.rugYarn,
    ...list.tiles,
    ...list.fabric,
  ];
}

/**
 * What's left to buy, priced: units per buying unit times the price the
 * user entered. Rows without a price are listed (so a price can be added)
 * but left out of the total.
 */
export function shoppingCost(list: ShoppingList, prices: UnitPrices): ShoppingCost {
  const units = new Map<string, number>();
  for (const line of quantityLines(list)) {
    const key = priceKeyFor(line);
    if (!key || line.toBuy <= 0) continue;
    units.set(key, (units.get(key) ?? 0) + line.toBuy);
  }
  const rows: CostRow[] = [...units.entries()].map(([key, count]) => {
    const price = prices[key];
    const rounded = Math.round(count * 1000) / 1000;
    return {
      key,
      label: labelFor(key),
      unit: unitFor(key),
      units: rounded,
      cost:
        typeof price === 'number' && price >= 0 ? Math.round(rounded * price * 100) / 100 : null,
    };
  });
  const total = Math.round(rows.reduce((sum, row) => sum + (row.cost ?? 0), 0) * 100) / 100;
  return { rows, total, complete: rows.every((row) => row.cost !== null) };
}

/** The currency people in a shop region usually pay in. */
export function defaultCurrency(region: string): string {
  return region === 'UK' ? 'GBP' : region === 'EU' ? 'EUR' : 'USD';
}

/** "$12.50", "12,50 €": a price in the user's own format; falls back to "12.50 XYZ". */
export function formatMoney(amount: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** A three-letter currency code the browser can format, upper-cased; null otherwise. */
export function validCurrency(code: string): string | null {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) return null;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: upper });
    return upper;
  } catch {
    return null;
  }
}
