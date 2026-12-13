export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Lab {
  l: number;
  a: number;
  b: number;
}

/**
 * A colour from a manufacturer's catalogue: a DMC thread, or (with `brand`
 * set) a fuse bead such as Perler or Hama. The name is historical; DMC was
 * the only catalogue at first.
 */
export interface DmcColor {
  code: string;
  name: string;
  hex: string;
  rgb: Rgb;
  lab: Lab;
  /** Maker, for catalogues other than DMC thread (e.g. 'Perler'). Absent means DMC. */
  brand?: string;
  /** Bead finish; only bead catalogues set it. */
  finish?: BeadFinish;
  /**
   * Present when the colour comes from one of the user's own colour sets;
   * `brand` is then the set's name and `code` may be empty (codes are
   * optional in a set).
   */
  colorSet?: { id: string; name: string };
}

/**
 * How a fuse bead looks once ironed. Anything but `solid` (see-through,
 * sparkly, glowing...) reads differently from its swatch, so photo conversion
 * leaves those out unless asked.
 */
export type BeadFinish =
  'solid' | 'translucent' | 'glow' | 'glitter' | 'pearl' | 'neon' | 'metallic' | 'striped';

/** One fuse-bead product line, e.g. Hama Midi. */
export interface BeadCatalogue {
  /** Stable id, stored on patterns, e.g. 'hama-midi'. */
  id: string;
  brand: string;
  /** Product line as sold, e.g. 'Hama Midi'. */
  line: string;
  /** Bead diameter (and peg spacing) in millimetres. */
  beadSizeMm: number;
  colors: DmcColor[];
}

/** A user-defined color not backed by a manufacturer catalog entry. */
export interface CustomColor {
  hex: string;
  rgb: Rgb;
  label?: string;
}

export function isDmcColor(color: DmcColor | CustomColor): color is DmcColor {
  return 'code' in color;
}

/**
 * "DMC 310 — Black", "Hama H01 — White", "My yarn 12 — Moss" (a colour set
 * colour; "My yarn — Moss" when it has no code), or a custom colour's label
 * or hex.
 */
export function catalogueLabel(color: DmcColor | CustomColor): string {
  if (!isDmcColor(color)) return color.label ?? color.hex;
  const source = color.brand ?? 'DMC';
  return color.code ? `${source} ${color.code} — ${color.name}` : `${source} — ${color.name}`;
}

/** Two catalogue colours are the same colour: same maker (or set) and code. */
export function sameCatalogueColor(a: DmcColor, b: DmcColor): boolean {
  if (a.colorSet || b.colorSet) {
    if (a.colorSet?.id !== b.colorSet?.id) return false;
    // Codes are optional in a set; without one, a colour is its name and hex.
    return a.code || b.code
      ? a.code === b.code
      : a.name === b.name && a.hex.toUpperCase() === b.hex.toUpperCase();
  }
  return a.code === b.code && (a.brand ?? 'DMC') === (b.brand ?? 'DMC');
}
