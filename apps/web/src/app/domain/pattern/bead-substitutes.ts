import type { MatchQuality } from '@hobbygrid/color';
import type { DmcColor } from '@hobbygrid/types';

/** How strongly to flag a match (the same values as the shared badge's tones). */
export type MatchTone = 'success' | 'neutral' | 'warning' | 'danger';

const TONES: Record<MatchQuality, MatchTone> = {
  Exact: 'success',
  'Very close': 'success',
  Close: 'neutral',
  Noticeable: 'warning',
  Different: 'danger',
};

/** Badge colour for a substitute's match quality. */
export function matchQualityTone(quality: MatchQuality): MatchTone {
  return TONES[quality];
}

/** ΔE to one decimal, the precision people can make sense of. */
export function formatDeltaE(deltaE: number): string {
  return deltaE.toFixed(1);
}

/** "H01 White": a bead's code and name, without the brand (the column says which line). */
export function beadName(color: Pick<DmcColor, 'code' | 'name'>): string {
  return `${color.code} ${color.name}`;
}

/** One sentence explaining ΔE, shown under substitute tables. */
export const DELTA_E_HINT =
  'ΔE measures how different two colors look: below 1 you can’t tell them apart, 1–3 shows only up close, and above 12 they’re clearly different colors.';
