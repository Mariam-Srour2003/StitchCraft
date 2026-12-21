import { readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';

import type { AnalyzeImageParams } from '@hobbygrid/types';

import type { ImageMeasurements } from './analyze-image';
import {
  adviseFromMeasurements,
  analyzeImage,
  fillText,
  findSpriteSize,
  headAndShoulders,
} from './analyze-image';

const target = (over: Partial<AnalyzeImageParams> = {}): AnalyzeImageParams => ({
  targetType: 'cross_stitch',
  width: 80,
  height: 80,
  colorCount: 24,
  ...over,
});

/** A photo that should pass every rule. */
const goodPhoto = (over: Partial<ImageMeasurements> = {}): ImageMeasurements => ({
  source: { width: 800, height: 800 },
  sharpness: 500,
  brightness: 0.5,
  contrast: 0.8,
  clipped: 0.01,
  confetti: 0.02,
  colorsUsed: 24,
  averageRegionSize: 20,
  faces: [],
  preview: { width: 1, height: 1, dataUrl: 'data:image/png;base64,' },
  ...over,
});

const codes = (m: ImageMeasurements, t = target()) =>
  adviseFromMeasurements(m, t).advice.map((a) => a.code);

describe('adviseFromMeasurements', () => {
  it('sends every text as a template too, which fills back to the same English', () => {
    const result = adviseFromMeasurements(
      goodPhoto({
        source: { width: 60, height: 40 },
        faces: [{ x: 0.4, y: 0.4, width: 0.05, height: 0.05 }],
        sharpness: 30,
        brightness: 0.2,
        confetti: 0.3,
      }),
      target(),
    );
    expect(result.advice.length).toBeGreaterThan(3);
    for (const advice of result.advice) {
      expect(advice.i18n).toBeDefined();
      expect(fillText(advice.i18n!.title)).toBe(advice.title);
      expect(fillText(advice.i18n!.detail)).toBe(advice.detail);
      if (advice.fixLabel) expect(fillText(advice.i18n!.fixLabel!)).toBe(advice.fixLabel);
    }
    expect(fillText(result.summaryI18n!)).toBe(result.summary);
    // The summary names the top issue as a nested template, lower-cased in English.
    expect(result.summaryI18n!.params?.['issue']).toMatchObject({ lowerFirst: true });
    expect(result.summary).toMatch(/: the picture will be squashed sideways by 33%\.$/);
  });

  it('gives a clean bill of health to a good photo', () => {
    const result = adviseFromMeasurements(goodPhoto(), target());
    expect(result.verdict).toBe('great');
    expect(result.score).toBe(100);
    expect(result.advice).toEqual([]);
    expect(result.summary).toMatch(/good pattern/);
  });

  describe('faces', () => {
    const face = (height: number) => ({ x: 0.45, y: 0.4, width: height, height });

    it('flags a far-away face as unrecognisable and offers a crop to it', () => {
      // 5% of an 80-stitch-tall pattern = 4 stitches
      const result = adviseFromMeasurements(goodPhoto({ faces: [face(0.05)] }), target());
      expect(result.faces[0].stitchHeight).toBe(4);
      const advice = result.advice[0];
      expect(advice).toMatchObject({ code: 'face-too-small', severity: 'problem' });
      expect(advice.fix?.kind).toBe('crop');
      // one problem, nothing else wrong: still no better than "fair"
      expect(result.verdict).toBe('fair');
      expect(result.score).toBeLessThan(70);
    });

    it('grades by stitch height: simplified, recognisable, good', () => {
      expect(codes(goodPhoto({ faces: [face(0.15)] }))).toContain('face-small'); // 12
      expect(codes(goodPhoto({ faces: [face(0.3)] }))).toContain('face-ok'); // 24
      expect(codes(goodPhoto({ faces: [face(0.5)] }))).toContain('face-good'); // 40
    });

    it('the same photo is fine at a bigger pattern size', () => {
      const small = codes(goodPhoto({ faces: [face(0.1)] }), target({ width: 80, height: 80 }));
      const big = codes(goodPhoto({ faces: [face(0.1)] }), target({ width: 300, height: 300 }));
      expect(small).toContain('face-too-small');
      expect(big).toContain('face-good');
    });

    it('notes uneven faces in a group photo', () => {
      expect(codes(goodPhoto({ faces: [face(0.4), { ...face(0.05), x: 0.1 }] }))).toContain(
        'faces-uneven',
      );
    });

    it('suggests more colours for skin', () => {
      const result = adviseFromMeasurements(
        goodPhoto({ faces: [face(0.5)] }),
        target({ colorCount: 10 }),
      );
      expect(result.advice.map((a) => a.code)).toContain('skin-needs-colors');
      expect(result.suggested.colorCount).toBe(24);
    });

    it('does not suggest more colours than the chosen colour set has', () => {
      const result = adviseFromMeasurements(
        goodPhoto({ faces: [face(0.5)] }),
        target({ colorCount: 10, colorSetId: 'set-1' }),
        12,
      );
      expect(result.advice.map((a) => a.code)).not.toContain('skin-needs-colors');
      expect(result.suggested.colorCount).toBe(10);
    });

    it('does not ask for more colours for filet crochet, which has two levels', () => {
      const result = adviseFromMeasurements(
        goodPhoto({ faces: [face(0.5)] }),
        target({ colorCount: 10, targetType: 'crochet_filet' }),
      );
      expect(result.advice.map((a) => a.code)).not.toContain('skin-needs-colors');
    });
  });

  it('warns about stretching and suggests proportional dimensions', () => {
    const result = adviseFromMeasurements(
      goodPhoto({ source: { width: 1200, height: 800 } }),
      target({ width: 90, height: 90 }),
    );
    expect(result.advice[0]).toMatchObject({ code: 'aspect-mismatch', severity: 'problem' });
    expect(result.advice[0].fix).toEqual({ kind: 'size', width: 90, height: 60 });
    expect(result.suggested).toMatchObject({ width: 90, height: 60 });
  });

  it('bead weaving compares shapes as charted: tall Delica beads plus the half-bead stagger', () => {
    // A square photo; peyote 40 beads wide x 32 rows = 52 x 52 mm, so it fits.
    const fits = adviseFromMeasurements(
      goodPhoto({ source: { width: 800, height: 800 } }),
      target({ targetType: 'bead_weaving', beadStitch: 'peyote', width: 40, height: 32 }),
    );
    expect(fits.advice.map((a) => a.code)).not.toContain('aspect-mismatch');
    expect(fits.suggested).toMatchObject({ width: 40, height: 32 });

    // 40 x 40 peyote beads would squash it: suggest 32 rows. Brick turns the bead: 50 rows.
    const squashed = adviseFromMeasurements(
      goodPhoto({ source: { width: 800, height: 800 } }),
      target({ targetType: 'bead_weaving', beadStitch: 'peyote', width: 40, height: 40 }),
    );
    expect(squashed.advice[0]).toMatchObject({ code: 'aspect-mismatch' });
    expect(squashed.advice[0].fix).toEqual({ kind: 'size', width: 40, height: 32 });
    const brick = adviseFromMeasurements(
      goodPhoto({ source: { width: 800, height: 800 } }),
      target({ targetType: 'bead_weaving', beadStitch: 'brick', width: 40, height: 40 }),
    );
    expect(brick.suggested).toMatchObject({ width: 40, height: 50 });
  });

  it('flags a photo smaller than the pattern and suggests shrinking', () => {
    const result = adviseFromMeasurements(
      goodPhoto({ source: { width: 50, height: 50 } }),
      target({ width: 100, height: 100 }),
    );
    expect(result.advice[0].code).toBe('low-resolution');
    expect(result.suggested).toMatchObject({ width: 50, height: 50 });
  });

  it('flags blur, darkness and flatness, and suggests auto-enhance', () => {
    expect(codes(goodPhoto({ sharpness: 10 }))).toContain('blurry');
    const dark = adviseFromMeasurements(goodPhoto({ brightness: 0.1 }), target());
    expect(dark.advice.map((a) => a.code)).toContain('too-dark');
    expect(dark.suggested.enhance).toBe(true);
    expect(codes(goodPhoto({ brightness: 0.9 }))).toContain('too-bright');
    expect(codes(goodPhoto({ contrast: 0.2 }))).toContain('low-contrast');
  });

  it('judges confetti by craft: diamond painting tolerates more', () => {
    expect(codes(goodPhoto({ confetti: 0.15 }))).toContain('confetti');
    expect(codes(goodPhoto({ confetti: 0.15 }), target({ targetType: 'diamond' }))).toContain(
      'some-confetti',
    );
  });

  it('does not ask for settings that are already on', () => {
    const t = target({ cleanup: true, enhance: true });
    const result = adviseFromMeasurements(goodPhoto({ confetti: 0.2, brightness: 0.1 }), t);
    expect(result.advice.map((a) => a.code)).toEqual(
      expect.arrayContaining(['confetti-cleaned', 'too-dark']),
    );
    expect(result.advice.find((a) => a.code === 'too-dark')?.fix).toBeUndefined();
    expect(result.advice.some((a) => a.fix?.kind === 'cleanup')).toBe(false);
    expect(result.suggested).toMatchObject({ cleanup: true, enhance: true });
  });

  describe('pixel art', () => {
    it('never suggests cleanup or warns about single pixels, which are deliberate', () => {
      const t = target({ pixelArt: true, width: 16, height: 16, dither: 'full' });
      const result = adviseFromMeasurements(goodPhoto({ confetti: 0.3 }), t);
      const found = result.advice.map((a) => a.code);
      expect(found).not.toContain('confetti');
      expect(found).not.toContain('blending');
      expect(found).not.toContain('small-pattern');
      expect(result.advice.some((a) => a.fix?.kind === 'cleanup')).toBe(false);
    });

    it('passes on the detected sprite size, only in pixel-art mode', () => {
      const m = goodPhoto({ spriteSize: { width: 16, height: 16 } });
      expect(adviseFromMeasurements(m, target({ pixelArt: true })).spriteSize).toEqual({
        width: 16,
        height: 16,
      });
      expect(adviseFromMeasurements(m, target()).spriteSize).toBeUndefined();
    });
  });

  it('for paint by number, warns about tiny regions instead of confetti', () => {
    const pbn = target({ targetType: 'color_by_number', colorCount: 30 });
    const result = adviseFromMeasurements(goodPhoto({ averageRegionSize: 2, confetti: 0.3 }), pbn);
    expect(result.advice.map((a) => a.code)).toEqual(['too-many-regions']);
    expect(result.suggested.colorCount).toBe(12);
    expect(result.metrics.averageRegionSize).toBe(2);
  });

  it('orders advice most serious first and lowers the score accordingly', () => {
    const result = adviseFromMeasurements(
      goodPhoto({ confetti: 0.08, sharpness: 10, source: { width: 1600, height: 800 } }),
      target(),
    );
    const order = { problem: 0, warning: 1, info: 2, good: 3 };
    const severities = result.advice.map((a) => order[a.severity]);
    expect(severities).toEqual([...severities].sort());
    expect(result.verdict).toBe('poor');
  });
});

describe('headAndShoulders', () => {
  it('frames the face with room for hair and shoulders, inside the photo', () => {
    const crop = headAndShoulders([{ x: 0.45, y: 0.3, width: 0.1, height: 0.1 }], 1, 1);
    expect(crop).not.toBeNull();
    if (!crop) return;
    expect(crop.y).toBeLessThan(0.3);
    expect(crop.y + crop.height).toBeGreaterThan(0.4);
    expect(crop.x).toBeLessThan(0.45);
    expect(crop.x + crop.width).toBeGreaterThan(0.55);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(1.0001);
    expect(crop.width / crop.height).toBeCloseTo(1, 1); // square pattern, square photo
  });

  it('returns null when the face already fills the photo', () => {
    expect(headAndShoulders([{ x: 0.1, y: 0.1, width: 0.8, height: 0.7 }], 1, 1)).toBeNull();
  });
});

describe('analyzeImage (real photo)', () => {
  const photo = readFileSync(join(__dirname, 'faces', '__fixtures__', 'astronaut-256.png'));

  it('finds the face and says how big it will be in stitches', async () => {
    const result = await analyzeImage(photo, target({ width: 60, height: 60 }));
    expect(result.source).toEqual({ width: 256, height: 256 });
    expect(result.faces.length).toBeGreaterThanOrEqual(1);
    // face box is 49/256 of the height -> ~11 stitches at 60 tall
    expect(result.faces.map((f) => f.stitchHeight)).toContain(11);
    expect(result.advice.some((a) => a.code.startsWith('face-'))).toBe(true);
    expect(result.metrics.colorsUsed).toBeGreaterThan(1);
    expect(result.preview).toMatchObject({ width: 60, height: 60 });
    expect(result.preview.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('focuses the trial conversion on the face, as the conversion will', async () => {
    const settings = { width: 60, height: 60, colorCount: 8 };
    const preview = async (over: Partial<AnalyzeImageParams>) =>
      (await analyzeImage(photo, target({ ...settings, ...over }))).preview.dataUrl;
    const [off, on, crossDefault, paintDefault, paintOff] = await Promise.all([
      preview({ subjectWeighting: false }),
      preview({ subjectWeighting: true }),
      preview({}),
      preview({ targetType: 'color_by_number' }),
      preview({ targetType: 'color_by_number', subjectWeighting: false }),
    ]);
    expect(on).not.toBe(off);
    // On by default for cross-stitch; off by default for paint by number.
    expect(crossDefault).toBe(on);
    expect(paintDefault).toBe(paintOff);
  }, 30_000);

  it('shrinks the preview for big patterns but keeps proportions', async () => {
    const result = await analyzeImage(photo, target({ width: 400, height: 200, cleanup: true }));
    expect(result.preview.width * result.preview.height).toBeLessThanOrEqual(120 * 120 + 200);
    expect(result.preview.width / result.preview.height).toBeCloseTo(2, 1);
  });

  it('rejects data that is not an image', async () => {
    await expect(analyzeImage(Buffer.from('not an image'), target())).rejects.toThrow();
  });

  it('handles a tiny image without faces', async () => {
    const tiny = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .png()
      .toBuffer();
    const result = await analyzeImage(tiny, target({ width: 40, height: 40 }));
    expect(result.faces).toEqual([]);
    expect(result.advice[0].code).toBe('low-resolution');
  });

  describe('pixel art and transparency', () => {
    /** A 4x4 sprite (red square on a transparent ground) scaled 16x. */
    const sprite = () => {
      const size = 64;
      const data = Buffer.alloc(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const inside = x >= 16 && x < 48 && y >= 16 && y < 48;
          data.set(inside ? [220, 30, 30, 255] : [0, 0, 0, 0], (y * size + x) * 4);
        }
      }
      return sharp(data, { raw: { width: size, height: size, channels: 4 } })
        .png()
        .toBuffer();
    };

    it('detects the sprite size in pixel-art mode', async () => {
      const result = await analyzeImage(
        await sprite(),
        target({ width: 64, height: 64, pixelArt: true }),
      );
      expect(result.spriteSize).toEqual({ width: 4, height: 4 });
      const plain = await analyzeImage(await sprite(), target({ width: 64, height: 64 }));
      expect(plain.spriteSize).toBeUndefined();
    });

    it('findSpriteSize: null for a photo', async () => {
      expect(await findSpriteSize(photo)).toBeNull();
      expect(await findSpriteSize(await sprite())).toEqual({ width: 4, height: 4 });
    });

    it('leaves the transparent background empty (transparent) in the preview', async () => {
      const result = await analyzeImage(await sprite(), target({ width: 4, height: 4 }));
      expect(result.metrics.colorsUsed).toBe(1);
      const png = Buffer.from(result.preview.dataUrl.split(',')[1], 'base64');
      const { data, info } = await sharp(png)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const alpha = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
      expect([alpha(0, 0), alpha(1, 1), alpha(3, 3)]).toEqual([0, 255, 0]);
    });
  });
});
