/**
 * What you already own, for every craft (#62). Each entry is one item from a
 * shopping list: a DMC skein, a bag of drills, a pack of fuse beads, grams
 * of seed beads, yards of canvas or quilt fabric, packs of rug yarn, or
 * sheets/pieces of a mosaic material. Quantities are in the unit the
 * shopping list buys that item in, so owned amounts subtract directly.
 *
 * Yarn for knitting and crochet and paint aren't here: the shopping list
 * gives no quantity for them, so there is nothing to subtract.
 */
export type StashKind =
  'thread' | 'drill' | 'bead' | 'seed-bead' | 'canvas-yarn' | 'rug-yarn' | 'tile' | 'fabric';

export const STASH_KIND_VALUES: readonly StashKind[] = [
  'thread',
  'drill',
  'bead',
  'seed-bead',
  'canvas-yarn',
  'rug-yarn',
  'tile',
  'fabric',
];

/** How each kind is counted, singular and plural. */
export const STASH_KIND_UNITS: Readonly<Record<StashKind, [string, string]>> = {
  thread: ['skein', 'skeins'],
  drill: ['bag', 'bags'],
  bead: ['pack', 'packs'],
  'seed-bead': ['gram', 'grams'],
  'canvas-yarn': ['yard', 'yards'],
  'rug-yarn': ['pack', 'packs'],
  tile: ['unit', 'units'],
  fabric: ['yard', 'yards'],
};

/** Headings for the stash page, in this order. */
export const STASH_KIND_LABELS: Readonly<Record<StashKind, string>> = {
  thread: 'Embroidery floss',
  drill: 'Diamond drills',
  bead: 'Fuse beads',
  'seed-bead': 'Seed beads',
  'canvas-yarn': 'Needlepoint yarn',
  'rug-yarn': 'Rug yarn',
  tile: 'Mosaic pieces',
  fabric: 'Quilt fabric',
};

export interface StashEntry {
  kind: StashKind;
  /**
   * The shopping-list key: the DMC code for floss and drills, the bead line
   * and code for fuse beads, the material and size for mosaics.
   */
  key: string;
  /** What to show: "310 Black", "Hama Midi H18 Black", "20 mm tile, Red". */
  label: string;
  hex: string;
  /** In the kind's unit; halves allowed (half a skein). */
  quantity: number;
  /** The unit when it isn't the kind's usual one (a mosaic's "pads", "gross"). */
  unit?: string | null;
}

/** Limits the API holds stash entries to. */
export const STASH_LIMITS = {
  entries: 5000,
  keyLength: 120,
  labelLength: 120,
  unitLength: 20,
  maxQuantity: 100_000,
} as const;

/** A stash entry's identity: kind and key together. */
export function stashId(kind: StashKind, key: string): string {
  return `${kind}|${key}`;
}

/** Rounds a quantity to the nearest half, never negative. */
export function normalizeStashQuantity(quantity: number): number {
  const value = Math.round(Number(quantity) * 2) / 2;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, STASH_LIMITS.maxQuantity);
}
