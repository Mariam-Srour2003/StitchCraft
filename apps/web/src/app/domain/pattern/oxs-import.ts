import { assignSymbols, dmcCodeOf, findDmcByCode, hexToRgb, type OxsChart } from '@hobbygrid/color';
import type { PaletteEntry } from '@hobbygrid/types';

/**
 * A chart file's threads as a Hobbygrid palette: DMC numbers ("DMC 310")
 * become the DMC thread, so skein counts and shopping work; anything else
 * (Anchor, a brand we don't list, a plain colour) becomes a custom colour
 * labelled with the file's number and name.
 */
export function paletteFromOxs(chart: Pick<OxsChart, 'colors'>): PaletteEntry[] {
  const symbols = assignSymbols(chart.colors.length);
  return chart.colors.map((color, index) => {
    const code = dmcCodeOf(color.number);
    const dmc = code ? findDmcByCode(code) : undefined;
    const label = [color.number, color.name].filter(Boolean).join(' ') || color.hex;
    return {
      index,
      color: dmc ?? { hex: color.hex, rgb: hexToRgb(color.hex), label },
      symbol: symbols[index],
    };
  });
}

/** How many things the file had that a Hobbygrid chart can't hold yet. */
export function skippedCount(chart: Pick<OxsChart, 'skipped'>): number {
  const { partStitches, ornaments, backstitches } = chart.skipped;
  return partStitches + ornaments + backstitches;
}
