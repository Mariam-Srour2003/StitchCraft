import sharp from 'sharp';

import {
  buildGridFromPixels,
  cleanupMinRegionSize,
  conversionCatalogue,
  craftLattice,
  craftProfile,
  detectSpriteSize,
  effectiveCleanup,
  effectiveDither,
  minPaintAreaCells,
  twoLevelOptions,
  usesSubjectWeighting,
} from '@hobbygrid/color';

import type {
  AdviceFix,
  AnalyzeImageParams,
  DetectedFace,
  DmcColor,
  ImageAdvice,
  ImageAnalysis,
  ImageMetrics,
  LocalizedText,
  PaletteEntry,
  PatternType,
  RelativeBox,
} from '@hobbygrid/types';
import {
  computeRegions,
  decodeGrid,
  EMPTY_CELL,
  hasLatticeOutline,
  latticeCellCount,
  latticeExtent,
  latticeHeightFor,
  MAX_PATTERN_DIMENSION,
  removeStrayStitches,
} from '@hobbygrid/types';

import { findFacesInOriented } from './faces/find-faces';
import type { GrayImage } from './faces/haar-cascade';
import { toGray } from './faces/haar-cascade';
import { latticePixels } from './stitch-pixels';
/** The test conversion is capped at this many cells; metrics are proportions so they carry over. */
const SIMULATION_CELLS = 120 * 120;

/**
 * How tall (in stitches) the detector's face box - roughly brows to chin -
 * has to be. Below ~10 the eyes are a single stitch each and a face is just
 * a skin-coloured blob; around 18 eyes, nose and mouth are distinct; from
 * ~28 there's room for shading.
 */
export const FACE_STITCHES = { unrecognisable: 10, simplified: 18, good: 28 } as const;

/** Everything the advice rules need, measured from the photo. */
export interface ImageMeasurements {
  source: { width: number; height: number };
  /** Laplacian variance at ~3 px per stitch (detail finer than a stitch is lost anyway). */
  sharpness: number;
  brightness: number;
  contrast: number;
  clipped: number;
  confetti: number;
  colorsUsed: number;
  averageRegionSize: number;
  faces: RelativeBox[];
  preview: ImageAnalysis['preview'];
  /** Pixel art only: the sprite behind an exact upscale, if there is one. */
  spriteSize?: { width: number; height: number };
}

// --- measuring ---------------------------------------------------------------

export async function measureImage(
  buffer: Buffer,
  target: AnalyzeImageParams,
  colorSet?: readonly DmcColor[],
): Promise<ImageMeasurements> {
  // .rotate() applies EXIF orientation, matching the conversion pipeline.
  const oriented = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).toBuffer();
  const { width: sourceWidth = 1, height: sourceHeight = 1 } = await sharp(oriented).metadata();

  const finding = findFacesInOriented(oriented, sourceWidth, sourceHeight);
  const [faces, tone, sharpness, simulation, spriteSize] = await Promise.all([
    finding,
    measureTone(oriented),
    measureSharpness(oriented, target),
    // The conversion itself reads the original (stitchPixels orients it), so
    // transparency survives into the preview as empty cells. The trial
    // conversion focuses on the faces just as the real one will, and uses
    // the user's colour set when one is chosen.
    finding.then((found) =>
      simulateConversion(
        buffer,
        target,
        usesSubjectWeighting(target.targetType, target.subjectWeighting) ? found : [],
        colorSet,
      ),
    ),
    target.pixelArt ? findSpriteSize(buffer) : Promise.resolve(null),
  ]);

  return {
    source: { width: sourceWidth, height: sourceHeight },
    sharpness,
    ...tone,
    ...simulation,
    faces,
    ...(spriteSize ? { spriteSize } : {}),
  };
}

/** Sprites bigger than this (pixels) aren't searched: real pixel art is far smaller. */
const MAX_SPRITE_SEARCH_PIXELS = 4096 * 4096;

/** Whether this image is pixel art scaled up by a whole number, and if so from what size. */
export async function findSpriteSize(
  buffer: Buffer,
): Promise<{ width: number; height: number } | null> {
  const meta = await sharp(buffer).metadata();
  if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_SPRITE_SEARCH_PIXELS) return null;
  const { data, info } = await sharp(buffer)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return detectSpriteSize(data, info.width, info.height, info.channels);
}

async function rawRgb(
  image: sharp.Sharp,
): Promise<{ data: Buffer; width: number; height: number; channels: number }> {
  const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

async function measureTone(
  oriented: Buffer,
): Promise<Pick<ImageMeasurements, 'brightness' | 'contrast' | 'clipped'>> {
  const { data, width, height, channels } = await rawRgb(
    sharp(oriented).resize(256, 256, { fit: 'inside' }),
  );
  const gray = toGray(data, width, height, channels).data;
  const histogram = new Array<number>(256).fill(0);
  let total = 0;
  for (const v of gray) {
    histogram[v]++;
    total += v;
  }
  const percentile = (p: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += histogram[v];
      if (seen >= p * gray.length) return v;
    }
    return 255;
  };
  let clipped = 0;
  for (let v = 0; v <= 4; v++) clipped += histogram[v] + histogram[255 - v];
  return {
    brightness: total / gray.length / 255,
    // 1st-99th so a large plain background doesn't read as "no contrast".
    contrast: (percentile(0.99) - percentile(0.01)) / 255,
    clipped: clipped / gray.length,
  };
}

async function measureSharpness(oriented: Buffer, target: AnalyzeImageParams): Promise<number> {
  // Judge blur at the scale the pattern can show: ~3 px per stitch.
  const w = Math.max(16, Math.min(400, target.width * 3));
  const h = Math.max(16, Math.min(400, target.height * 3));
  const { data, width, height, channels } = await rawRgb(
    sharp(oriented).resize(w, h, { fit: 'fill' }),
  );
  return laplacianVariance(toGray(data, width, height, channels));
}

export function laplacianVariance(img: GrayImage): number {
  const { width, height, data } = img;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = data[i - 1] + data[i + 1] + data[i - width] + data[i + width] - 4 * data[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

async function simulateConversion(
  source: Buffer,
  target: AnalyzeImageParams,
  subjects: readonly RelativeBox[],
  colorSet: readonly DmcColor[] | undefined,
): Promise<Pick<ImageMeasurements, 'confetti' | 'colorsUsed' | 'averageRegionSize' | 'preview'>> {
  const shrink = Math.min(1, Math.sqrt(SIMULATION_CELLS / (target.width * target.height)));
  const width = Math.max(1, Math.round(target.width * shrink));
  const height = Math.max(1, Math.round(target.height * shrink));
  const lattice = craftLattice(target.targetType, target);
  const { pixels, transparent } = await latticePixels(source, width, height, lattice, {
    enhance: target.enhance,
    pixelArt: target.pixelArt,
  });
  // Pegs that exist: on a hexagon or round board, fewer than width x height.
  const cells = latticeCellCount(lattice, width, height);
  const result = buildGridFromPixels(pixels, width, height, target.colorCount, {
    transparent,
    subjects,
    lattice,
    cleanup: effectiveCleanup(target.cleanup, target.pixelArt),
    dither: effectiveDither(target.targetType, target.dither, target.pixelArt),
    catalogue: conversionCatalogue(
      target.targetType,
      target.beadCatalogueId,
      colorSet,
      target.mosaicMaterial,
    ),
    twoLevel: twoLevelOptions(target.targetType, target.filetThreshold),
    // the trial grid can be smaller than the pattern; scale the area threshold with it
    minRegionSize: craftProfile(target.targetType).converter.paintRegions
      ? Math.max(2, Math.round(minPaintAreaCells(target.width * target.height) * shrink * shrink))
      : cleanupMinRegionSize(target.targetType, target.width * target.height),
  });
  const rows = decodeGrid(result.grid, width);
  // Confetti is measured before cleanup - it's what cleanup is for.
  const stray = result.cleanup?.strayStitchesRemoved ?? removeStrayStitches(rows, lattice).changed;
  const { regions } = computeRegions(rows, width, height);
  return {
    confetti: stray / cells,
    colorsUsed: result.palette.length,
    averageRegionSize: cells / Math.max(1, regions.length),
    preview: await previewPng(
      rows,
      previewPalette(target.targetType, result.palette),
      width,
      height,
    ),
  };
}

/**
 * Colours the preview draws with: the palette, except for two-level crafts
 * (filet), whose filled blocks are drawn dark like on a filet chart - the
 * thread is usually white, which would not show against the open mesh.
 */
function previewPalette(
  type: PatternType,
  palette: readonly PaletteEntry[],
): readonly PaletteEntry[] {
  if (!craftProfile(type).converter.twoLevel) return palette;
  return palette.map((entry) => ({
    ...entry,
    color: { ...entry.color, hex: '#2B2622', rgb: { r: 43, g: 38, b: 34 } },
  }));
}

/**
 * The trial conversion as a PNG, one pixel per stitch, for the converter's
 * preview. Empty cells (a transparent background) are transparent.
 */
async function previewPng(
  rows: readonly Int16Array[],
  palette: readonly PaletteEntry[],
  width: number,
  height: number,
): Promise<ImageAnalysis['preview']> {
  const data = Buffer.alloc(width * height * 4, 0);
  rows.forEach((row, y) =>
    row.forEach((index, x) => {
      if (index === EMPTY_CELL) return;
      const rgb = palette[index]?.color.rgb;
      if (rgb) data.set([rgb.r, rgb.g, rgb.b, 255], (y * width + x) * 4);
    }),
  );
  const png = await sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
  return { width, height, dataUrl: `data:image/png;base64,${png.toString('base64')}` };
}

// --- advising (pure) ----------------------------------------------------------

const SEVERITY_ORDER = { problem: 0, warning: 1, info: 2, good: 3 } as const;
const SEVERITY_PENALTY = { problem: 30, warning: 12, info: 3, good: 0 } as const;

const clampDimension = (n: number) => Math.max(1, Math.min(MAX_PATTERN_DIMENSION, Math.round(n)));

/**
 * Turns measurements into plain-language advice, a score and a suggested set
 * of converter settings. Pure, so every rule is unit-tested directly.
 */
export function adviseFromMeasurements(
  m: ImageMeasurements,
  target: AnalyzeImageParams,
  /** Colours available to choose from - a user's colour set can be small. */
  maxColors = Infinity,
): ImageAnalysis {
  const advice: ImageAdvice[] = [];
  const add = ({ title, detail, fixLabel, ...item }: AdviceInput) => {
    // "Use 24 colours" is no help when the chosen colour set has only 10.
    if (item.fix?.kind === 'colors' && item.fix.colorCount > maxColors) return;
    const i18n = {
      title: localized(title),
      detail: localized(detail),
      ...(fixLabel !== undefined ? { fixLabel: localized(fixLabel) } : {}),
    };
    advice.push({
      ...item,
      title: fillText(i18n.title),
      detail: fillText(i18n.detail),
      ...(i18n.fixLabel ? { fixLabel: fillText(i18n.fixLabel) } : {}),
      i18n,
    });
  };
  const isPhotoCraft = !craftProfile(target.targetType).converter.paintRegions;
  const sourceAspect = m.source.width / m.source.height;
  // Shapes compare as charted: seed beads are taller than wide and staggered.
  const lattice = craftLattice(target.targetType, target);
  const extent = latticeExtent(lattice, target.width, target.height);
  const targetAspect = extent.width / extent.height;
  /** Rows that keep the photo's proportions at a given width. */
  const heightFor = (width: number) =>
    clampDimension(latticeHeightFor(lattice, width, sourceAspect));

  // Size that keeps the photo's proportions at the requested width.
  const proportionalHeight = heightFor(target.width);

  // 1. Proportions
  // A hexagon or round board is filled by cropping the photo, never stretching it.
  const stretch = hasLatticeOutline(lattice) ? 0 : targetAspect / sourceAspect - 1;
  if (Math.abs(stretch) > 0.04) {
    add({
      code: 'aspect-mismatch',
      severity: Math.abs(stretch) > 0.15 ? 'problem' : 'warning',
      title: say(
        stretch > 0
          ? 'The picture will be stretched sideways by {percent}%'
          : 'The picture will be squashed sideways by {percent}%',
        { percent: Math.round(Math.abs(stretch) * 100) },
      ),
      detail: say(
        'The photo is {pw}x{ph} but the pattern is {w}x{h} stitches. Faces and round things look wrong when stretched. Keep the proportions, or crop the photo to the shape you want.',
        { pw: m.source.width, ph: m.source.height, w: target.width, h: target.height },
      ),
      fix: { kind: 'size', width: target.width, height: proportionalHeight },
      fixLabel: say('Use {w} x {h}', { w: target.width, h: proportionalHeight }),
    });
  }

  // 2. Resolution
  const pixelsPerStitch = Math.min(m.source.width / target.width, m.source.height / target.height);
  if (pixelsPerStitch < 1) {
    const width = clampDimension(Math.min(target.width, m.source.width));
    add({
      code: 'low-resolution',
      severity: 'problem',
      title: 'The photo is smaller than the pattern',
      detail: say(
        'There is less than one photo pixel per stitch, so the pattern will be made of blurry, blocky guesses. Use a bigger photo, or make the pattern at most {n} stitches wide.',
        { n: m.source.width },
      ),
      fix: { kind: 'size', width, height: heightFor(width) },
      fixLabel: say('Shrink to {n} wide', { n: width }),
    });
  } else if (pixelsPerStitch < 2) {
    add({
      code: 'borderline-resolution',
      severity: 'info',
      title: 'Only just enough pixels',
      detail:
        'Each stitch is made from one or two photo pixels, so edges may look jagged. A larger original photo will give cleaner lines.',
    });
  }

  // 3. Faces
  const faces: DetectedFace[] = m.faces.map((box) => ({
    box,
    stitchHeight: Math.round(box.height * target.height),
  }));
  if (faces.length > 0) {
    const largest = Math.max(...faces.map((f) => f.stitchHeight));
    const smallest = Math.min(...faces.map((f) => f.stitchHeight));
    const one = faces.length === 1;
    const count = { n: faces.length };
    const crop = headAndShoulders(
      faces.map((f) => f.box),
      targetAspect,
      sourceAspect,
    );
    const growFactor = FACE_STITCHES.good / Math.max(1, largest);
    const grownWidth = clampDimension(target.width * growFactor);
    const grownHeight = heightFor(grownWidth);
    const enlarge = say('Enlarge to {n} wide', { n: grownWidth });
    const sizeFix: AdviceFix | undefined =
      growFactor > 1 && target.width * growFactor <= MAX_PATTERN_DIMENSION
        ? { kind: 'size', width: grownWidth, height: grownHeight }
        : undefined;

    if (largest < FACE_STITCHES.unrecognisable) {
      add({
        code: 'face-too-small',
        severity: 'problem',
        title: one
          ? 'The face will be too small to recognise'
          : say('The {n} faces will be too small to recognise', count),
        detail: say(
          one
            ? 'It will be only about {n} stitches tall, so eyes, nose and mouth shrink to a stitch or less and the face becomes a blur of skin colour. People who are far away in a photo nearly always stitch badly. Crop in close to the face, or make the pattern much bigger.'
            : 'The biggest will be only about {n} stitches tall, so eyes, nose and mouth shrink to a stitch or less and the face becomes a blur of skin colour. People who are far away in a photo nearly always stitch badly. Crop in close to the face, or make the pattern much bigger.',
          { n: largest },
        ),
        fix: crop ? { kind: 'crop', box: crop } : sizeFix,
        fixLabel: crop ? 'Crop to the face' : sizeFix ? enlarge : undefined,
      });
    } else if (largest < FACE_STITCHES.simplified) {
      add({
        code: 'face-small',
        severity: 'warning',
        title: one
          ? 'The face will be very simplified'
          : say('The {n} faces will be very simplified', count),
        detail: say(
          "About {n} stitches tall: you'll see where the eyes and mouth are, but not who it is. Aim for at least {good} stitches - crop closer or make the pattern bigger.",
          { n: largest, good: FACE_STITCHES.good },
        ),
        fix: crop ? { kind: 'crop', box: crop } : sizeFix,
        fixLabel: crop ? 'Crop to the face' : sizeFix ? enlarge : undefined,
      });
    } else if (largest < FACE_STITCHES.good) {
      add({
        code: 'face-ok',
        severity: 'info',
        title: one
          ? 'The face will be recognisable but simple'
          : say('The {n} faces will be recognisable but simple', count),
        detail: say(
          'About {n} stitches tall. Fine features and soft shading will be lost; a bigger pattern keeps more of them.',
          { n: largest },
        ),
        fix: sizeFix,
        fixLabel: sizeFix ? enlarge : undefined,
      });
    } else {
      add({
        code: 'face-good',
        severity: 'good',
        title: one ? 'The face is a good size' : say('The {n} faces are a good size', count),
        detail: say('About {n} stitches tall - enough room for eyes, shading and expression.', {
          n: largest,
        }),
      });
    }
    if (
      faces.length > 1 &&
      smallest < FACE_STITCHES.unrecognisable &&
      largest >= FACE_STITCHES.unrecognisable
    ) {
      add({
        code: 'faces-uneven',
        severity: 'info',
        title: 'Some faces are much smaller than others',
        detail: say(
          'The smallest face will be about {n} stitches tall and will lose its features. Group photos work best when everyone is about the same distance away.',
          { n: smallest },
        ),
      });
    }
    // Two-level crafts (filet) have no colours to add.
    if (
      isPhotoCraft &&
      !craftProfile(target.targetType).converter.twoLevel &&
      target.colorCount < 20
    ) {
      add({
        code: 'skin-needs-colors',
        severity: 'info',
        title: 'Skin needs a few more colours',
        detail:
          'With fewer than ~20 colours, skin shading turns into hard bands. 24-30 colours usually look natural.',
        fix: { kind: 'colors', colorCount: 24 },
        fixLabel: 'Use 24 colours',
      });
    }
  }

  // 4. Sharpness (at stitch scale)
  if (m.sharpness < 60) {
    add({
      code: 'blurry',
      severity: m.sharpness < 25 ? 'problem' : 'warning',
      title: 'The photo is blurry at this size',
      detail:
        'Soft edges turn into wide bands of in-between colours. Use a sharper photo, or a smaller pattern (blur matters less when each stitch covers more of the photo).',
    });
  }

  // 5. Light and contrast
  const enhanceFix = target.enhance
    ? {}
    : { fix: { kind: 'enhance' } as const, fixLabel: 'Turn on Auto-enhance' };
  if (m.brightness < 0.25) {
    add({
      code: 'too-dark',
      severity: 'warning',
      title: 'The photo is dark',
      detail:
        'Dark areas merge into one or two near-black threads. Brighten the photo, or turn on Auto-enhance.',
      ...enhanceFix,
    });
  } else if (m.brightness > 0.82) {
    add({
      code: 'too-bright',
      severity: 'warning',
      title: 'The photo is very bright',
      detail:
        'Light areas will all become white or cream. Lower the brightness a little, or turn on Auto-enhance.',
      ...enhanceFix,
    });
  }
  if (m.contrast < 0.3) {
    add({
      code: 'low-contrast',
      severity: 'warning',
      title: 'The photo looks flat',
      detail:
        'Low contrast means similar threads everywhere and a washed-out result. Auto-enhance stretches the contrast.',
      ...enhanceFix,
    });
  }
  if (m.clipped > 0.2) {
    add({
      code: 'clipped',
      severity: 'info',
      title: 'Large pure black or white areas',
      detail:
        'Areas with no detail will be one flat colour. That is fine for a plain background, but not for a face or a sky.',
    });
  }

  // 6. Busy detail -> confetti / tiny regions. Pixel art places every pixel
  // on purpose and never blends or cleans up, so single pixels are fine.
  if (target.pixelArt) {
    // nothing to say
  } else if (craftProfile(target.targetType).converter.paintRegions) {
    if (m.averageRegionSize < 6) {
      add({
        code: 'too-many-regions',
        severity: m.averageRegionSize < 3 ? 'problem' : 'warning',
        title: 'Too many tiny areas to paint',
        detail: say(
          'Areas will average only {n} cells, so the canvas is mostly numbers. Use fewer colours (8-16 is typical for paint by number) and turn on Clean up.',
          { n: m.averageRegionSize.toFixed(1) },
        ),
        fix: { kind: 'colors', colorCount: Math.min(target.colorCount, 12) },
        fixLabel: 'Use 12 colours',
      });
    }
  } else {
    const confettiLimit = placedPieceByPiece(target.targetType) ? 0.2 : 0.12;
    const percent = Math.round(m.confetti * 100);
    if (effectiveDither(target.targetType, target.dither) !== 'none') {
      // Blending scatters stitches on purpose; warning about it would only
      // talk people out of the setting they just chose.
      add({
        code: 'blending',
        severity: 'info',
        title: 'Colour blending is on',
        detail:
          'Neighbouring threads are mixed so gradients look smooth from a distance. Expect more single stitches than usual; turn blending off for solid areas that are quicker to stitch.',
      });
    } else if (m.confetti > confettiLimit / 2 && target.cleanup) {
      add({
        code: 'confetti-cleaned',
        severity: 'good',
        title: 'Clean up will tidy scattered stitches',
        detail: say(
          "About {percent}% of the stitches would stand alone; Clean up gives each one its neighbours' colour.",
          { percent },
        ),
      });
    } else if (m.confetti > confettiLimit) {
      add({
        code: 'confetti',
        severity: 'warning',
        title: 'Lots of single scattered stitches',
        detail: say(
          'About {percent}% of the stitches would be lone "confetti" stitches - slow to stitch and noisy to look at. Clean up removes them; a simpler photo or plain background helps too.',
          { percent },
        ),
        fix: { kind: 'cleanup' },
        fixLabel: 'Turn on Clean up',
      });
    } else if (m.confetti > confettiLimit / 2) {
      add({
        code: 'some-confetti',
        severity: 'info',
        title: 'Some scattered stitches',
        detail: say(
          'About {percent}% of the stitches would stand alone. Clean up will tidy them.',
          {
            percent,
          },
        ),
        fix: { kind: 'cleanup' },
        fixLabel: 'Turn on Clean up',
      });
    }
  }

  // 7. Small patterns
  if (target.width * target.height < 40 * 40 && isPhotoCraft && !target.pixelArt) {
    add({
      code: 'small-pattern',
      severity: 'info',
      title: 'A small pattern holds little detail',
      detail:
        'Under about 40x40 stitches, photos turn into simple shapes. Logos, pets in close-up and simple scenes work best.',
    });
  }

  advice.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const problems = advice.filter((a) => a.severity === 'problem').length;
  // One problem caps the photo at "fair" and two at "poor", however clean the rest is:
  // an unrecognisable face isn't made up for by good lighting.
  const cap = problems >= 2 ? 44 : problems === 1 ? 69 : 100;
  const score = Math.max(
    0,
    Math.min(cap, 100 - advice.reduce((sum, a) => sum + SEVERITY_PENALTY[a.severity], 0)),
  );
  const verdict = score >= 85 ? 'great' : score >= 70 ? 'good' : score >= 45 ? 'fair' : 'poor';
  const top = advice.find((a) => a.severity === 'problem' || a.severity === 'warning');
  const issue: LocalizedText = { ...(top?.i18n?.title ?? { text: 'see below' }), lowerFirst: true };
  const summaryI18n: LocalizedText =
    verdict === 'great'
      ? { text: 'This photo should make a good pattern.' }
      : verdict === 'good'
        ? top
          ? say('Should work well. Worth checking: {issue}.', { issue })
          : { text: 'Should work well.' }
        : verdict === 'fair'
          ? say('This will work, with compromises: {issue}.', { issue })
          : say('This photo is likely to stitch badly: {issue}.', { issue });
  const summary = fillText(summaryI18n);

  const metrics: ImageMetrics = {
    sharpness: Math.round(m.sharpness),
    brightness: round2(m.brightness),
    contrast: round2(m.contrast),
    clipped: round2(m.clipped),
    confetti: round2(m.confetti),
    colorsUsed: m.colorsUsed,
    ...(craftProfile(target.targetType).converter.paintRegions
      ? { averageRegionSize: round2(m.averageRegionSize) }
      : {}),
  };

  return {
    source: m.source,
    target: { type: target.targetType, ...pickSize(target), colorCount: target.colorCount },
    score,
    verdict,
    summary,
    summaryI18n,
    metrics,
    faces,
    advice,
    suggested: suggestSettings(advice, target, proportionalHeight),
    preview: m.preview,
    ...(target.pixelArt && m.spriteSize ? { spriteSize: m.spriteSize } : {}),
  };
}

function suggestSettings(
  advice: readonly ImageAdvice[],
  target: AnalyzeImageParams,
  proportionalHeight: number,
): ImageAnalysis['suggested'] {
  const suggested = {
    width: target.width,
    height: proportionalHeight,
    colorCount: target.colorCount,
    enhance: !!target.enhance,
    cleanup: target.cleanup ?? !placedPieceByPiece(target.targetType),
  };
  for (const { fix } of advice) {
    if (!fix) continue;
    if (fix.kind === 'size') {
      // Shrinking for resolution wins over growing for faces.
      if (fix.width < suggested.width || suggested.width === target.width) {
        suggested.width = fix.width;
        suggested.height = fix.height;
      }
    } else if (fix.kind === 'colors') suggested.colorCount = fix.colorCount;
    else if (fix.kind === 'enhance') suggested.enhance = true;
    else if (fix.kind === 'cleanup') suggested.cleanup = true;
  }
  return suggested;
}

/**
 * A head-and-shoulders crop around the given faces (relative boxes), in the
 * pattern's proportions where possible. Null when the faces already fill
 * most of the photo (cropping wouldn't help).
 */
export function headAndShoulders(
  faces: readonly RelativeBox[],
  targetAspect: number,
  sourceAspect: number,
): RelativeBox | null {
  if (faces.length === 0) return null;
  const left = Math.min(...faces.map((f) => f.x));
  const top = Math.min(...faces.map((f) => f.y));
  const right = Math.max(...faces.map((f) => f.x + f.width));
  const bottom = Math.max(...faces.map((f) => f.y + f.height));
  // Detector boxes are brow-to-chin; add hair above and shoulders below.
  const faceH = bottom - top;
  let y0 = top - faceH * 0.6;
  let y1 = bottom + faceH * 0.9;
  let height = y1 - y0;
  // Width in relative units that gives the target aspect ratio in pixels.
  let width = Math.max((right - left) * 1.6, (height * targetAspect) / sourceAspect);
  height = Math.max(height, (width * sourceAspect) / targetAspect);
  width = Math.min(1, width);
  height = Math.min(1, height);
  const cx = (left + right) / 2;
  const cy = (y0 + y1) / 2;
  let x0 = Math.min(Math.max(0, cx - width / 2), 1 - width);
  y0 = Math.min(Math.max(0, cy - height / 2), 1 - height);
  y1 = y0 + height;
  x0 = Math.max(0, x0);
  if (width * height > 0.8) return null;
  return { x: round4(x0), y: round4(y0), width: round4(width), height: round4(y1 - y0) };
}

/**
 * `colorSet` is the user's own colour set (resolved by the caller, who
 * checks it belongs to them) when `target.colorSetId` names one.
 */
export async function analyzeImage(
  buffer: Buffer,
  target: AnalyzeImageParams,
  colorSet?: readonly DmcColor[],
): Promise<ImageAnalysis> {
  return adviseFromMeasurements(
    await measureImage(buffer, target, colorSet),
    target,
    colorSet?.length || Infinity,
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A finding as written: each text plain English, or a template with values. */
type AdviceText = string | LocalizedText;
type AdviceInput = Omit<ImageAdvice, 'title' | 'detail' | 'fixLabel' | 'i18n'> & {
  title: AdviceText;
  detail: AdviceText;
  fixLabel?: AdviceText;
};

/** A template and its values: "About {n} stitches tall." with { n: 18 }. */
function say(text: string, params: NonNullable<LocalizedText['params']>): LocalizedText {
  return { text, params };
}

function localized(text: AdviceText): LocalizedText {
  return typeof text === 'string' ? { text } : text;
}

/** The English text: the template with its values filled in. */
export function fillText({ text, params, lowerFirst: lower }: LocalizedText): string {
  const filled = text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params?.[key];
    if (value === undefined) return match;
    return typeof value === 'object' ? fillText(value) : String(value);
  });
  return lower ? lowerFirst(filled) : filled;
}
const pickSize = ({ width, height }: AnalyzeImageParams) => ({ width, height });

function placedPieceByPiece(type: PatternType): boolean {
  return craftProfile(type).converter.placedPieceByPiece;
}
