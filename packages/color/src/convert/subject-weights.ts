import type { RelativeBox } from '@hobbygrid/types';

/**
 * How strongly the subject (faces) counts when the palette is chosen.
 *
 * A face detector box runs roughly brow to chin, so it is grown to take in
 * hair, ears and neck, which share the face's colours and need them too.
 * Inside the grown box every pixel counts `weight` times; outside, the weight
 * eases back to 1 over `falloff` face-heights (smoothstep), so there is no
 * hard edge where the palette suddenly stops caring.
 */
export interface SubjectWeighting {
  /** How many times a subject pixel counts compared with a background pixel. */
  weight: number;
  /** Growth of the detector box, as fractions of its own height (top, bottom) and width (each side). */
  margin: { top: number; bottom: number; side: number };
  /** Width of the soft edge, in face-heights. 0 = hard edge. */
  falloff: number;
}

/**
 * Chosen on the conversion benchmark's portrait (the astronaut; 80, 100 and
 * 120 wide; 15, 20 and 30 colours; blending off and light), sweeping weight
 * 2-12, falloff 0-1 face-heights and three margins:
 *
 * - weight 4 cut the face's mean ΔE by 16% on average (lower in all 18 runs)
 *   while the whole picture's mean ΔE stayed level (-0.4%) and its view ΔE
 *   rose 0.8%. Weight 8 took another ~4% off the face but cost ~4% on the
 *   whole picture; weights 2-3 helped the face much less.
 * - at weight 4 a soft edge (falloff 0.5) helped the face more than a hard
 *   one (-19% vs -7% face mean ΔE with no margin).
 * - a wide margin (half a face of hair and neck) helped the face less
 *   (-13% vs -19%), probably because dark hair then claims the extra
 *   colours. A thin rim plus the falloff still covers hairline, ears and jaw.
 */
export const SUBJECT_WEIGHTING: SubjectWeighting = {
  weight: 4,
  margin: { top: 0.2, bottom: 0.2, side: 0.1 },
  falloff: 0.5,
};

/**
 * Per-pixel weights for choosing a palette: `options.weight` on and around
 * each subject box, easing to 1 elsewhere (where boxes overlap, the larger
 * weight wins). Row-major, one per pixel of a width x height image; boxes
 * are relative (0..1) to the image. Pure, so it is tested directly.
 *
 * Only palette *selection* uses these: every pixel is still mapped to its
 * nearest chosen colour, unweighted.
 */
export function subjectWeights(
  width: number,
  height: number,
  subjects: readonly RelativeBox[],
  options: SubjectWeighting = SUBJECT_WEIGHTING,
): Float32Array {
  const weights = new Float32Array(width * height).fill(1);
  const extra = options.weight - 1;
  if (extra <= 0) return weights;

  for (const box of subjects) {
    const faceW = box.width * width;
    const faceH = box.height * height;
    if (faceW <= 0 || faceH <= 0) continue;
    // Grown box, in pixel coordinates (edges, not centres).
    const left = box.x * width - faceW * options.margin.side;
    const right = (box.x + box.width) * width + faceW * options.margin.side;
    const top = box.y * height - faceH * options.margin.top;
    const bottom = (box.y + box.height) * height + faceH * options.margin.bottom;
    const fade = options.falloff * faceH;

    const x0 = Math.max(0, Math.floor(left - fade));
    const x1 = Math.min(width - 1, Math.ceil(right + fade));
    const y0 = Math.max(0, Math.floor(top - fade));
    const y1 = Math.min(height - 1, Math.ceil(bottom + fade));
    for (let y = y0; y <= y1; y++) {
      const cy = y + 0.5;
      const dy = cy < top ? top - cy : cy > bottom ? cy - bottom : 0;
      for (let x = x0; x <= x1; x++) {
        const cx = x + 0.5;
        const dx = cx < left ? left - cx : cx > right ? cx - right : 0;
        const distance = Math.hypot(dx, dy);
        let strength: number;
        if (distance === 0) strength = 1;
        else if (distance >= fade) strength = 0;
        else {
          const t = distance / fade;
          strength = 1 - t * t * (3 - 2 * t);
        }
        const w = 1 + extra * strength;
        const i = y * width + x;
        if (w > weights[i]) weights[i] = w;
      }
    }
  }
  return weights;
}
