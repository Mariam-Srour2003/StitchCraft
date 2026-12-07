import type { ColorSetColor, DmcColor } from '@hobbygrid/types';

import { hexToRgb, srgbToLab } from '../space/srgb-lab';

/**
 * A user's colour set as a catalogue conversion can match against. RGB and
 * Lab are worked out here (the set stores only what people type); each
 * colour carries the set's name as its `brand`, so legends and the
 * materials list read "My yarn 12 — Moss".
 */
export function colorSetCatalogue(set: {
  id: string;
  name: string;
  colors: readonly ColorSetColor[];
}): DmcColor[] {
  return set.colors.map((color) => {
    const rgb = hexToRgb(color.hex);
    return {
      code: color.code ?? '',
      name: color.name,
      hex: color.hex.toUpperCase(),
      rgb,
      lab: srgbToLab(rgb),
      brand: set.name,
      colorSet: { id: set.id, name: set.name },
    };
  });
}
