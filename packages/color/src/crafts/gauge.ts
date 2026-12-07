import type { PatternMeta, PatternType } from '@hobbygrid/types';

import { gaugeAspect } from '../knitting/colorwork';
import { craftProfile } from './craft-profiles';

/**
 * Gauge-based sizing shared by the web canvas and the API's chart PDF, so a
 * knit stitch has the same shape on screen and on paper.
 */

/** Stitches and rows per 10 cm. */
export interface Gauge {
  stitches: number;
  rows: number;
}

type GaugeMeta = Pick<PatternMeta, 'stitchGauge' | 'rowGauge'>;

/**
 * A gauge-sized pattern's gauge (its own, else the craft's default); null
 * for crafts not sized by gauge.
 */
export function gaugeFor(type: PatternType, meta: GaugeMeta): Gauge | null {
  const fallback = craftProfile(type).defaultGauge;
  if (!fallback) return null;
  return {
    stitches: positiveOr(meta.stitchGauge, fallback.stitches),
    rows: positiveOr(meta.rowGauge, fallback.rows),
  };
}

/**
 * The gauge the pattern itself stores (both values set and positive), for a
 * craft sized by gauge; null when it only has the craft's default or none.
 */
export function storedGauge(type: PatternType, meta: GaugeMeta): Gauge | null {
  if (!craftProfile(type).defaultGauge) return null;
  if (!isPositive(meta.stitchGauge) || !isPositive(meta.rowGauge)) return null;
  return { stitches: meta.stitchGauge, rows: meta.rowGauge };
}

/**
 * One cell's width / height as drawn: 1 for square-celled crafts; for a
 * craft with non-square cells, from the pattern's gauge (rows over
 * stitches per 10 cm), falling back to the craft's default.
 */
export function cellAspectFor(type: PatternType, meta: GaugeMeta): number {
  const profile = craftProfile(type);
  if (profile.cellAspect === 1) return 1;
  const gauge = gaugeFor(type, meta);
  return gauge ? gaugeAspect(gauge.stitches, gauge.rows) : profile.cellAspect;
}

/** Finished width and height in cm of `stitches` x `rows` worked at `gauge`. */
export function finishedSizeCm(
  stitches: number,
  rows: number,
  gauge: Gauge,
): { widthCm: number; heightCm: number } {
  return { widthCm: (stitches / gauge.stitches) * 10, heightCm: (rows / gauge.rows) * 10 };
}

function isPositive(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function positiveOr(value: number | undefined, fallback: number): number {
  return isPositive(value) ? value : fallback;
}
