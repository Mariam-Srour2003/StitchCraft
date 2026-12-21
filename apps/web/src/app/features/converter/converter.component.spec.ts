import { HttpErrorResponse } from '@angular/common/http';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import type { ConversionJob, ImageAnalysis, PaletteEntry } from '@hobbygrid/types';

import { encodeJpeg, encodePng, loadImageFile } from '@app/core/browser/image-io';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { ConversionsApiService } from '@app/data-access/conversions-api.service';
import type { RgbaImage } from '@app/domain/image/image-ops';

import {
  ADVICE_DEBOUNCE_MS,
  ANALYSIS_DEBOUNCE_MS,
  ConverterComponent,
  POLL_INTERVAL_MS,
  PREVIEW_DEBOUNCE_MS,
} from './converter.component';
import type { PreviewWorker } from './live-preview/live-preview-client';
import type {
  PreviewRequest,
  PreviewResponse,
  PreviewResultMessage,
} from './live-preview/preview-protocol';
import { PREVIEW_WORKER_FACTORY } from './live-preview/preview-worker-factory';

jest.mock('@app/core/browser/image-io', () => ({
  loadImageFile: jest.fn(),
  encodeJpeg: jest.fn(),
  encodePng: jest.fn(),
  paintToCanvas: jest.fn(),
}));

// The real factory needs import.meta (a bundler feature); jsdom has no
// workers anyway. Tests that want the live preview provide a fake worker.
jest.mock('./live-preview/create-preview-worker', () => ({ createPreviewWorker: () => null }));

const loadImage = loadImageFile as jest.Mock;
const encode = encodeJpeg as jest.Mock;
const encodeAsPng = encodePng as jest.Mock;

/** A 300x200 photo (3:2). */
const photo = (width = 300, height = 200): RgbaImage => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4).fill(128),
});

function makeJob(overrides: Partial<ConversionJob> = {}): ConversionJob {
  return {
    id: 'job-1',
    userId: 'user-1',
    status: 'processing',
    progress: 10,
    params: {
      sourceImageRef: 'x',
      targetType: 'cross_stitch',
      width: 60,
      height: 60,
      colorCount: 24,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeAnalysis(overrides: Partial<ImageAnalysis> = {}): ImageAnalysis {
  return {
    source: { width: 300, height: 200 },
    target: { type: 'cross_stitch', width: 60, height: 40, colorCount: 24 },
    score: 58,
    verdict: 'fair',
    summary: 'This will work, with compromises.',
    metrics: {
      sharpness: 300,
      brightness: 0.5,
      contrast: 0.8,
      clipped: 0,
      confetti: 0.05,
      colorsUsed: 20,
    },
    faces: [{ box: { x: 0.5, y: 0.5, width: 0.1, height: 0.1 }, stitchHeight: 4 }],
    advice: [
      {
        code: 'face-too-small',
        severity: 'problem',
        title: 'The face will be too small to recognise',
        detail: '...',
        fix: { kind: 'crop', box: { x: 0.4, y: 0.4, width: 0.3, height: 0.3 } },
        fixLabel: 'Crop to the face',
      },
      {
        code: 'skin-needs-colors',
        severity: 'info',
        title: 'Skin needs a few more colours',
        detail: '...',
        fix: { kind: 'colors', colorCount: 30 },
        fixLabel: 'Use 30 colours',
      },
    ],
    suggested: { width: 80, height: 53, colorCount: 30, enhance: true, cleanup: true },
    preview: { width: 60, height: 40, dataUrl: 'data:image/png;base64,AAAA' },
    ...overrides,
  };
}

/** Lets the (0 ms) advisor debounce and promise chains run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('ConverterComponent', () => {
  let fixture: ComponentFixture<ConverterComponent>;
  let component: ConverterComponent;
  let conversionsApi: {
    create: jest.Mock;
    get: jest.Mock;
    analyze: jest.Mock;
    visionAdviceStatus: jest.Mock;
    visionAdvice: jest.Mock;
    textDesignStatus: jest.Mock;
    textDesign: jest.Mock;
  };
  let router: { navigate: jest.Mock };
  let colorSetsApi: { list: jest.Mock };

  beforeEach(async () => {
    loadImage.mockReset().mockResolvedValue(photo());
    encode.mockReset().mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }));
    encodeAsPng.mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));

    conversionsApi = {
      create: jest.fn(),
      get: jest.fn(),
      analyze: jest.fn(() => of(makeAnalysis())),
      visionAdviceStatus: jest.fn(() => of({ enabled: false })),
      visionAdvice: jest.fn(),
      textDesignStatus: jest.fn(() => of({ enabled: false })),
      textDesign: jest.fn(),
    };
    router = { navigate: jest.fn() };
    colorSetsApi = { list: jest.fn(() => of([])) };

    await TestBed.configureTestingModule({
      imports: [ConverterComponent],
      providers: [
        { provide: ConversionsApiService, useValue: conversionsApi },
        { provide: ColorSetsApiService, useValue: colorSetsApi },
        { provide: Router, useValue: router },
        { provide: ANALYSIS_DEBOUNCE_MS, useValue: 0 },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConverterComponent);
    fixture.componentRef.setInput('projectId', 'proj-1');
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const file = () => new File(['data'], 'cat.png', { type: 'image/png' });

  async function selectPhoto(): Promise<void> {
    await component.onFilesSelected([file()]);
    fixture.detectChanges();
  }

  it('starts in the select phase, with tips for good photos', () => {
    expect(component['phase']()).toBe('select');
    expect(fixture.nativeElement.textContent).toContain('What makes a photo stitch well');
  });

  it('opens the photo, sizes the pattern to its proportions and checks it', async () => {
    await selectPhoto();
    expect(component['phase']()).toBe('configure');
    expect(loadImage).toHaveBeenCalledWith(expect.any(File), 2000);
    expect([component['width'](), component['height']()]).toEqual([60, 40]);
    expect(component['analysisState']()).toBe('loading');

    await settle();
    expect(conversionsApi.analyze).toHaveBeenCalledTimes(1);
    // nothing edited: the original file is analysed, untouched
    const [blob, params] = conversionsApi.analyze.mock.calls[0];
    expect(blob).toBeInstanceOf(File);
    expect(params).toEqual({
      targetType: 'cross_stitch',
      width: 60,
      height: 40,
      colorCount: 24,
      enhance: false,
      cleanup: true,
      dither: 'none',
    });
    expect(component['analysisState']()).toBe('ready');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('The face will be too small to recognise');
  });

  it('shows a friendly error when the file is not an image', async () => {
    loadImage.mockRejectedValueOnce(new Error('decode'));
    await component.onFilesSelected([file()]);
    expect(component['phase']()).toBe('failed');
    expect(component['errorMessage']()).toContain("couldn't be opened");
  });

  it('re-checks once after a burst of changes, with the latest settings', async () => {
    await selectPhoto();
    await settle();
    conversionsApi.analyze.mockClear();

    component.setColorCount(10);
    component.setColorCount(12);
    component.setEnhance(true);
    await settle();

    expect(conversionsApi.analyze).toHaveBeenCalledTimes(1);
    expect(conversionsApi.analyze.mock.calls[0][1]).toMatchObject({
      colorCount: 12,
      enhance: true,
    });
  });

  it('keeps proportions when width or height change, and when the photo is rotated', async () => {
    await selectPhoto();
    component.setWidth(90);
    expect(component['height']()).toBe(60);
    component.setHeight(30);
    expect(component['width']()).toBe(45);
    component.rotate(90); // photo is now 2:3
    expect([component['width'](), component['height']()]).toEqual([45, 68]);

    component.setKeepProportions(false);
    component.setHeight(10);
    expect(component['width']()).toBe(45);
  });

  it('crops to a fixed shape and follows the crop', async () => {
    await selectPhoto();
    component.setCropShape('square');
    expect(component['edits']().crop).not.toBeNull();
    expect(component['height']()).toBe(component['width']());
  });

  it('mirrors the crop box when flipping, so it frames the same thing', async () => {
    await selectPhoto();
    component.setCrop({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 });
    component.flip('h');
    const crop = component['edits']().crop;
    expect(crop?.x).toBeCloseTo(0.6);
    expect(crop).toMatchObject({ y: 0.2, width: 0.3, height: 0.4 });
    expect(component['edits']().flipH).toBe(true);
  });

  it('uploads the edited photo as a JPEG once anything is changed', async () => {
    await selectPhoto();
    await settle();
    component.setAdjustment('brightness', 20);
    await settle();
    expect(encode).toHaveBeenCalledTimes(1);
    expect(conversionsApi.analyze.mock.calls[1][0].type).toBe('image/jpeg');
  });

  it('applies a crop fix inside the current crop', async () => {
    await selectPhoto();
    component.setCrop({ x: 0.5, y: 0, width: 0.5, height: 1 });
    component.applyFix({ kind: 'crop', box: { x: 0, y: 0.5, width: 0.5, height: 0.5 } });
    expect(component['edits']().crop).toEqual({ x: 0.5, y: 0.5, width: 0.25, height: 0.5 });
  });

  it('applies colour, enhance, cleanup and size fixes', async () => {
    await selectPhoto();
    component.setCleanup(false);
    component.applyFix({ kind: 'colors', colorCount: 30 });
    component.applyFix({ kind: 'enhance' });
    component.applyFix({ kind: 'cleanup' });
    component.applyFix({ kind: 'size', width: 120, height: 80 });
    expect(component['colorCount']()).toBe(30);
    expect(component['enhance']()).toBe(true);
    expect(component['cleanup']()).toBe(true);
    expect([component['width'](), component['height']()]).toEqual([120, 80]);
  });

  it('blends colours lightly for diamond painting unless the user picks otherwise', async () => {
    await selectPhoto();
    expect(component['dither']()).toBe('none');
    component.setTargetType('diamond');
    expect(component['dither']()).toBe('light');
    component.setTargetType('cross_stitch');
    expect(component['dither']()).toBe('none');

    component.setDither('full');
    component.setTargetType('diamond');
    expect(component['dither']()).toBe('full');
  });

  it('converts fuse beads into the chosen bead line, with light blending', async () => {
    await selectPhoto();
    component.setTargetType('fuse_bead');
    fixture.detectChanges();
    expect(component['dither']()).toBe('light');
    const select = (fixture.nativeElement as HTMLElement).querySelector(
      '.converter-page__select',
    ) as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Width (beads)');

    select.value = 'hama-mini';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    conversionsApi.analyze.mockClear();
    component.requestAnalysis();
    await fixture.whenStable();
    expect(component['conversionParams']()).toMatchObject({
      targetType: 'fuse_bead',
      beadCatalogueId: 'hama-mini',
    });

    component.setTargetType('cross_stitch');
    expect(component['conversionParams']()).not.toHaveProperty('beadCatalogueId');
  });

  it('knitting: sizes the photo by gauge so the knit is not stretched, and sends the gauge', async () => {
    await selectPhoto(); // 3:2 photo, 60 x 40 for square cells
    component.setTargetType('knit_colorwork');
    fixture.detectChanges();
    // 60 stitches at 20 sts/10 cm = 30 cm wide -> 20 cm tall -> 20 x 28 / 10 = 56 rows.
    expect([component['width'](), component['height']()]).toEqual([60, 56]);
    expect(component['dither']()).toBe('none');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Stitches per 10 cm');
    expect(text).toContain('colour reference');
    expect(text).toContain('30.0 × 20.0 cm');
    expect(component['conversionParams']()).toMatchObject({
      targetType: 'knit_colorwork',
      width: 60,
      height: 56,
      stitchGauge: 20,
      rowGauge: 28,
    });

    // A tighter row gauge needs more rows for the same picture.
    component.setGauge('rows', 32);
    expect(component['height']()).toBe(64);
    component.setHeight(32);
    expect(component['width']()).toBe(30);
    component.setGauge('stitches', 0); // ignored
    expect(component['gauge']()).toEqual({ stitches: 20, rows: 32 });

    // Back to square cells: plain photo proportions, no gauge sent.
    component.setTargetType('cross_stitch');
    expect(component['height']()).toBe(20);
    expect(component['conversionParams']()).not.toHaveProperty('stitchGauge');
  });

  it('starts latch hook with few colours and no blending, and says the colours are a reference', async () => {
    await selectPhoto();
    expect(component['colorCount']()).toBe(24);
    component.setTargetType('latch_hook');
    fixture.detectChanges();
    expect(component['colorCount']()).toBe(10);
    expect(component['dither']()).toBe('none');
    expect(component['allowsBlending']()).toBe(false);
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Width (knots)');
    expect(text).toContain('closest stranded-cotton');
    expect(component['conversionParams']()).toMatchObject({
      targetType: 'latch_hook',
      colorCount: 10,
      cleanup: true,
    });

    component.setTargetType('cross_stitch');
    fixture.detectChanges();
    expect(component['colorCount']()).toBe(24);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
      'closest stranded-cotton',
    );
  });

  it('keeps a colour count the user chose when switching craft', async () => {
    await selectPhoto();
    component.setColorCount(16);
    component.setTargetType('latch_hook');
    expect(component['colorCount']()).toBe(16);
  });

  it('converts needlepoint without blending by default, but allows it', async () => {
    await selectPhoto();
    component.setTargetType('needlepoint');
    fixture.detectChanges();
    expect(component['dither']()).toBe('none');
    expect(component['allowsBlending']()).toBe(true);
    expect(component['colorCount']()).toBe(24);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Width (stitches)');
    // #38 groups the craft switch by family (crochet styles under one choice).
    const labels = component['craftOptions'].map((o) => o.label);
    expect(labels).toContain('Needlepoint');
    expect(labels).toContain('Latch Hook');
  });

  it('bead weaving: picks a stitch and sizes rows for tall, staggered Delica beads', async () => {
    await selectPhoto(); // a 3:2 photo, 60 wide
    component.setTargetType('bead_weaving');
    fixture.detectChanges();
    // peyote: 60 x 1.3 mm = 78 mm wide; (32 + 0.5) x 1.6 mm = 52 mm tall -> 3:2
    expect([component['width'](), component['height']()]).toEqual([60, 32]);
    expect(fixture.nativeElement.textContent).toContain('Stitch');
    expect(fixture.nativeElement.textContent).toMatch(/closest colours/i);
    expect(component['conversionParams']()).toMatchObject({
      targetType: 'bead_weaving',
      beadStitch: 'peyote',
      width: 60,
      height: 32,
    });
    expect(component['conversionParams']()).not.toHaveProperty('beadCatalogueId');

    // brick turns the bead: wide beads, rows staggered -> (60.5 x 1.6) / (rows x 1.3) = 3:2
    component.setBeadStitch('brick');
    expect(component['height']()).toBe(50);
    expect(component['conversionParams']()).toMatchObject({ beadStitch: 'brick' });

    // and back to square cells for other crafts
    component.setTargetType('cross_stitch');
    expect(component['height']()).toBe(40);
    expect(component['conversionParams']()).not.toHaveProperty('beadStitch');
  });

  describe('crochet', () => {
    const group = (label: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        `[role="radiogroup"][aria-label="${label}"]`,
      );
    const click = (label: string, option: string) => {
      const button = Array.from(group(label)?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === option,
      );
      if (!button) throw new Error(`No "${option}" in ${label}`);
      button.click();
      fixture.detectChanges();
    };

    it('offers crochet once in the craft switch, with a style choice under it', async () => {
      await selectPhoto();
      fixture.detectChanges();
      const crafts = Array.from(group('Pattern type')?.querySelectorAll('button') ?? []).map((b) =>
        b.textContent?.trim(),
      );
      expect(crafts.filter((c) => c === 'Crochet')).toHaveLength(1);
      expect(group('Crochet style')).toBeNull();

      click('Pattern type', 'Crochet');
      expect(component['targetType']()).toBe('crochet_c2c');
      expect(
        Array.from(group('Crochet style')?.querySelectorAll('button') ?? []).map((b) =>
          b.textContent?.trim(),
        ),
      ).toEqual(['Corner-to-corner', 'Tapestry', 'Filet']);
      // C2C: square tiles, sized in tiles per 10 cm.
      expect(fixture.nativeElement.textContent).toContain('Tiles across per 10 cm');
      expect([component['width'](), component['height']()]).toEqual([60, 40]);

      click('Crochet style', 'Tapestry');
      expect(component['targetType']()).toBe('crochet_tapestry');
      // 60 sts at 12 sts/10 cm = 50 cm wide -> 33.3 cm tall x 14 rows/10 cm = 47 rows.
      expect([component['width'](), component['height']()]).toEqual([60, 47]);
      expect(component['conversionParams']()).toMatchObject({ stitchGauge: 12, rowGauge: 14 });

      // Clicking Crochet again keeps the chosen style.
      click('Pattern type', 'Crochet');
      expect(component['targetType']()).toBe('crochet_tapestry');
      click('Pattern type', 'Knitting');
      expect(group('Crochet style')).toBeNull();
      expect(component['conversionParams']()).toMatchObject({ stitchGauge: 20, rowGauge: 28 });
    });

    it('filet: a cut-off instead of colours, automatic (Otsu) unless set', async () => {
      await selectPhoto();
      component.setTargetType('crochet_filet');
      fixture.detectChanges();
      const text = () => fixture.nativeElement.textContent as string;
      expect(text()).toContain('Automatic cut-off');
      expect(text()).not.toContain('Colors');
      expect(text()).not.toContain('Colour blending');
      expect(component['conversionParams']()).not.toHaveProperty('filetThreshold');

      const auto = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('label.converter-page__check'),
      )
        .find((l) => l.textContent?.includes('Automatic cut-off'))
        ?.querySelector('input');
      auto!.click();
      fixture.detectChanges();
      expect(text()).toContain('Cut-off (darker = filled)');
      expect(component['conversionParams']()).toMatchObject({
        targetType: 'crochet_filet',
        filetThreshold: 128,
      });
      component.setFiletThreshold(300);
      expect(component['filetThreshold']()).toBe(254);
      component.setFiletThreshold(undefined);
      expect(component['conversionParams']()).not.toHaveProperty('filetThreshold');

      // Other crafts never send a cut-off.
      component.setFiletThreshold(90);
      component.setTargetType('crochet_c2c');
      expect(component['conversionParams']()).not.toHaveProperty('filetThreshold');
    });
  });

  it('fuse beads: a hexagon or round pegboard is one board sized by pegs across', async () => {
    await selectPhoto(); // a 3:2 photo, 60 wide
    component.setTargetType('fuse_bead');
    fixture.detectChanges();
    // square boards: as before, and no board shape is sent
    expect(component['conversionParams']()).not.toHaveProperty('boardShape');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[aria-label="Pegboard shape"]')).not.toBeNull();

    component.setBoardShape('hexagon');
    fixture.detectChanges();
    // Hama's large hexagonal board: 31 pegs across, 31 rows, 721 pegs
    expect([component['width'](), component['height']()]).toEqual([31, 31]);
    expect(el.querySelector('[data-testid="board-pegs"]')?.textContent).toContain('721 pegs');
    expect(el.querySelector('[aria-label="Pegs across"]')).not.toBeNull();
    expect(component['conversionParams']()).toMatchObject({
      targetType: 'fuse_bead',
      boardShape: 'hexagon',
      width: 31,
      height: 31,
    });

    // a hexagon has an odd number of pegs across; the photo's shape doesn't change it
    component.setWidth(20);
    expect([component['width'](), component['height']()]).toEqual([21, 21]);
    component.setHeight(5);
    expect(component['height']()).toBe(21);

    component.setBoardShape('round');
    expect(component['width']()).toBe(27);
    expect(component['conversionParams']()).toMatchObject({ boardShape: 'round' });

    component.setBoardShape('square');
    expect(component['conversionParams']()).not.toHaveProperty('boardShape');
    expect(component['height']()).toBe(18); // 27 wide, 3:2 again
  });

  it('offers colour blending for every craft but paint by number', async () => {
    await selectPhoto();
    const blendingShown = () =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('sc-segmented-toggle'),
      ).some(
        (el) =>
          el.getAttribute('ariaLabel') === 'Colour blending' || el.textContent?.includes('Full'),
      );
    expect(blendingShown()).toBe(true);
    component.setTargetType('color_by_number');
    fixture.detectChanges();
    expect(blendingShown()).toBe(false);
  });

  describe('pixel art', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const checkbox = () => el().querySelector('[data-testid="pixel-art"]') as HTMLInputElement;
    const blendingShown = () => el().textContent?.includes('Colour blending') ?? false;

    async function turnOnPixelArt(): Promise<void> {
      checkbox().checked = true;
      checkbox().dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
    }

    it('is a checkbox with a one-line hint, off by default and not sent when off', async () => {
      await selectPhoto();
      await settle();
      expect(checkbox()).not.toBeNull();
      expect(checkbox().checked).toBe(false);
      expect(checkbox().closest('label')?.textContent).toContain('keep hard edges');
      expect(conversionsApi.analyze.mock.calls[0][1]).not.toHaveProperty('pixelArt');
    });

    it('when checked: re-checks the photo in pixel-art mode, hides blending, disables clean up', async () => {
      await selectPhoto();
      fixture.detectChanges();
      expect(blendingShown()).toBe(true);
      conversionsApi.analyze.mockClear();

      await turnOnPixelArt();

      expect(component['pixelArt']()).toBe(true);
      expect(conversionsApi.analyze).toHaveBeenCalledTimes(1);
      expect(conversionsApi.analyze.mock.calls[0][1]).toMatchObject({ pixelArt: true });
      expect(blendingShown()).toBe(false);
      const cleanupBox = Array.from(el().querySelectorAll('input[type="checkbox"]')).find((box) =>
        box.closest('label')?.textContent?.includes('Clean up'),
      ) as HTMLInputElement;
      expect(cleanupBox.disabled).toBe(true);
      expect(cleanupBox.checked).toBe(false);

      component.setPixelArt(false);
      fixture.detectChanges();
      expect(blendingShown()).toBe(true);
      expect(cleanupBox.disabled).toBe(false);
      expect(cleanupBox.checked).toBe(true);
    });

    it('shows the detected sprite size and uses it as the pattern size', async () => {
      conversionsApi.analyze.mockImplementation(() =>
        of(makeAnalysis({ spriteSize: { width: 16, height: 16 } })),
      );
      await selectPhoto();
      await settle();
      fixture.detectChanges();
      // Only in pixel-art mode.
      expect(el().querySelector('[data-testid="sprite-size"]')).toBeNull();

      await turnOnPixelArt();
      const panel = el().querySelector('[data-testid="sprite-size"]') as HTMLElement;
      expect(panel.textContent).toContain('16×16 sprite');
      const button = panel.querySelector('button') as HTMLButtonElement;
      expect(button.textContent).toContain('Use 16 × 16');

      button.click();
      fixture.detectChanges();
      expect([component['width'](), component['height']()]).toEqual([16, 16]);
      expect(panel.querySelector('button')).toBeNull();
      expect(panel.textContent).toContain('One cell per sprite pixel');
    });

    it('sends pixelArt with the conversion', async () => {
      conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
      conversionsApi.get.mockReturnValue(of(makeJob()));
      await selectPhoto();
      component.setPixelArt(true);
      await component.startConversion();
      expect(conversionsApi.create.mock.calls[0][2]).toMatchObject({ pixelArt: true });
    });

    it('uploads an edited picture as a PNG, so hard edges stay hard', async () => {
      await selectPhoto();
      component.setPixelArt(true);
      component.rotate(90);
      await settle();
      expect(encodeAsPng).toHaveBeenCalledTimes(1);
      expect(encode).not.toHaveBeenCalled();
      expect(conversionsApi.analyze.mock.calls.at(-1)?.[0].type).toBe('image/png');
    });
  });

  it('uploads an edited picture with a transparent background as a PNG, keeping it', async () => {
    const transparent = photo();
    transparent.data.fill(0, 3, 4); // first pixel fully transparent
    loadImage.mockResolvedValueOnce(transparent);
    await selectPhoto();
    component.setAdjustment('brightness', 20);
    await settle();
    expect(encodeAsPng).toHaveBeenCalledTimes(1);
    expect(encode).not.toHaveBeenCalled();
  });

  describe('focus colours on faces', () => {
    const checkbox = (): HTMLInputElement | undefined =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('label'))
        .find((label) => label.textContent?.includes('Focus colours on faces'))
        ?.querySelector('input') ?? undefined;

    it('is offered only once the photo check has found a face', async () => {
      conversionsApi.analyze.mockReturnValue(of(makeAnalysis({ faces: [] })));
      await selectPhoto();
      await settle();
      fixture.detectChanges();
      expect(checkbox()).toBeUndefined();

      conversionsApi.analyze.mockReturnValue(of(makeAnalysis()));
      component.setColorCount(30);
      await settle();
      fixture.detectChanges();
      expect(checkbox()).toBeDefined();
    });

    it('starts on, except for paint by number, and leaves the default to the server', async () => {
      await selectPhoto();
      await settle();
      fixture.detectChanges();
      expect(checkbox()?.checked).toBe(true);
      component.setTargetType('color_by_number');
      fixture.detectChanges();
      expect(checkbox()?.checked).toBe(false);
      expect(component['conversionParams']()).not.toHaveProperty('subjectWeighting');
    });

    it('sends the choice once the user changes it, and re-checks the photo', async () => {
      await selectPhoto();
      await settle();
      fixture.detectChanges();
      conversionsApi.analyze.mockClear();

      const box = checkbox() as HTMLInputElement;
      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await settle();

      expect(component['conversionParams']()).toMatchObject({ subjectWeighting: false });
      expect(conversionsApi.analyze).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ subjectWeighting: false }),
      );
    });

    it('goes back to the default for a new photo', async () => {
      await selectPhoto();
      component.setFocusFaces(false);
      await selectPhoto();
      expect(component['conversionParams']()).not.toHaveProperty('subjectWeighting');
    });
  });

  it('"apply all" crops first, then sizes to the new shape', async () => {
    await selectPhoto();
    await settle();
    component.applyAllSuggestions();
    expect(component['edits']().crop).toEqual({ x: 0.4, y: 0.4, width: 0.3, height: 0.3 });
    expect(component['colorCount']()).toBe(30);
    expect(component['enhance']()).toBe(true);
    // crop is 90x60 px of a 300x200 photo (3:2), so 80 wide -> 53 tall
    expect([component['width'](), component['height']()]).toEqual([80, 53]);
  });

  it('marks faces on the photo, mapped through the crop that was analysed', async () => {
    await selectPhoto();
    await settle();
    expect(component['faceMarkers']()).toEqual([
      { box: { x: 0.5, y: 0.5, width: 0.1, height: 0.1 }, label: '4 st', tone: 'problem' },
    ]);
  });

  it('ignores a response that is out of date by the time it arrives', async () => {
    const first = new Subject<ImageAnalysis>();
    const second = new Subject<ImageAnalysis>();
    conversionsApi.analyze.mockReturnValueOnce(first).mockReturnValueOnce(second);
    await selectPhoto();
    await settle(); // first check is in flight

    component.setColorCount(40); // ...and is now out of date
    first.next(makeAnalysis({ score: 11 }));
    first.complete();
    expect(component['analysisState']()).toBe('loading');
    expect(component['analysis']()).toBeNull();

    await settle();
    second.next(makeAnalysis({ score: 88 }));
    second.complete();
    expect(component['analysisState']()).toBe('ready');
    expect(component['analysis']()?.score).toBe(88);
  });

  it('drops a check that finishes after the photo was cleared', async () => {
    const pending = new Subject<ImageAnalysis>();
    conversionsApi.analyze.mockReturnValueOnce(pending);
    await selectPhoto();
    await settle();
    component.reset();
    pending.next(makeAnalysis());
    expect(component['analysis']()).toBeNull();
    expect(component['analysisState']()).toBe('idle');
  });

  describe('AI second opinion', () => {
    const advice = {
      subject: 'a woman in a spacesuit',
      verdict: 'fair' as const,
      summary: 'Her face is small in the frame.',
      keep: ['the orange suit'],
      lose: ['her expression'],
      tips: ['Crop to her head and shoulders'],
    };

    /** A component created after the status call is mocked as enabled. */
    async function enabledComponent() {
      conversionsApi.visionAdviceStatus.mockReturnValue(of({ enabled: true }));
      fixture = TestBed.createComponent(ConverterComponent);
      fixture.componentRef.setInput('projectId', 'proj-1');
      component = fixture.componentInstance;
      fixture.detectChanges();
      await selectPhoto();
    }

    it('is not offered unless the server has it switched on', async () => {
      await selectPhoto();
      expect(fixture.nativeElement.textContent).not.toContain('AI second opinion');
    });

    it('asks only when the user clicks, then shows what will and will not survive', async () => {
      conversionsApi.visionAdvice.mockReturnValue(of(advice));
      await enabledComponent();
      expect(conversionsApi.visionAdvice).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).toContain('Sends this photo to Anthropic');

      await component.askVision();
      fixture.detectChanges();
      expect(conversionsApi.visionAdvice).toHaveBeenCalledWith(expect.any(File), {
        targetType: 'cross_stitch',
        width: 60,
        height: 40,
        colorCount: 24,
        enhance: false,
        cleanup: true,
        dither: 'none',
        language: 'en',
      });
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('a woman in a spacesuit');
      expect(text).toContain('her expression');
      expect(text).toContain('Crop to her head and shoulders');
    });

    it('marks the advice out of date once the photo or settings change', async () => {
      conversionsApi.visionAdvice.mockReturnValue(of(advice));
      await enabledComponent();
      await component.askVision();
      component.setColorCount(12);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('for an earlier version');
    });

    it("shows the server's reason when it cannot help", async () => {
      conversionsApi.visionAdvice.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 429,
              error: { statusCode: 429, message: 'AI advice is busy - try again in a minute' },
            }),
        ),
      );
      await enabledComponent();
      await component.askVision();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(
        'AI advice is busy - try again in a minute',
      );
    });

    it('drops an answer that arrives after a different photo was chosen', async () => {
      const pending = new Subject<typeof advice>();
      conversionsApi.visionAdvice.mockReturnValue(pending);
      await enabledComponent();
      await component.askVision();
      await selectPhoto(); // a new photo
      pending.next(advice);
      expect(component['visionAdvice']()).toBeNull();
    });
  });

  it('shows the advisor error state but still allows converting', async () => {
    conversionsApi.analyze.mockReturnValue(throwError(() => new Error('500')));
    await selectPhoto();
    await settle();
    expect(component['analysisState']()).toBe('error');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Couldn't check this photo");
  });

  it('reset() clears the photo and the advice', async () => {
    await selectPhoto();
    await settle();
    component.reset();
    expect(component['phase']()).toBe('select');
    expect(component['selectedFile']()).toBeNull();
    expect(component['analysis']()).toBeNull();
  });

  it('sends the settings, the photo and its name when converting', async () => {
    conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
    conversionsApi.get.mockReturnValue(of(makeJob()));
    await selectPhoto();
    component.setTargetType('diamond');
    component.setKeepProportions(false);
    component.setWidth(80);
    component.setHeight(90);
    component.setColorCount(15);

    await component.startConversion();

    expect(conversionsApi.create).toHaveBeenCalledWith(
      'proj-1',
      expect.any(File),
      {
        targetType: 'diamond',
        width: 80,
        height: 90,
        colorCount: 15,
        enhance: false,
        cleanup: true,
        dither: 'light',
      },
      'cat.png',
    );
    expect(component['phase']()).toBe('converting');
  });

  it('offers Mosaic and Pixel quilt as crafts', async () => {
    await selectPhoto();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Mosaic');
    expect(text).toContain('Pixel Quilt');
  });

  it('starts mosaics and quilts on 12 solid colours with cleanup, unless colours were chosen', async () => {
    await selectPhoto();
    expect(component['colorCount']()).toBe(24);
    component.setTargetType('mosaic');
    expect(component['colorCount']()).toBe(12);
    expect(component['dither']()).toBe('none');
    expect(component['cleanup']()).toBe(true);
    component.setTargetType('cross_stitch');
    expect(component['colorCount']()).toBe(24);
    component.setTargetType('pixel_quilt');
    expect(component['colorCount']()).toBe(12);

    component.setColorCount(18);
    component.setTargetType('mosaic');
    expect(component['colorCount']()).toBe(18);
  });

  it('converts a mosaic with its tile size and grout, and says what the colours stand for', async () => {
    conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
    conversionsApi.get.mockReturnValue(of(makeJob()));
    await selectPhoto();
    component.setTargetType('mosaic');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Width (tiles)');
    expect(el.textContent).toContain('Tile size');
    expect(el.textContent).toContain('Grout gap (mm)');
    expect(el.textContent).toContain('colour reference');
    // The colour-set picker (#34) comes first now: find the tile-size select by its label.
    const select = Array.from(el.querySelectorAll('label'))
      .find((label) => label.textContent?.includes('Tile size'))
      ?.querySelector('select') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual([
      '10 mm',
      '12 mm',
      '20 mm',
      '25 mm',
    ]);
    select.value = '10';
    select.dispatchEvent(new Event('change'));
    component.setGrout(1.5);

    await component.startConversion();
    expect(conversionsApi.create.mock.calls[0][2]).toMatchObject({
      targetType: 'mosaic',
      colorCount: 12,
      tileSizeMm: 10,
      groutMm: 1.5,
    });
    // The photo check doesn't take sizes (the API rejects unknown fields).
    expect(component['conversionParams']()).not.toHaveProperty('tileSizeMm');
  });

  it('converts a pixel quilt with its finished square size', async () => {
    conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
    conversionsApi.get.mockReturnValue(of(makeJob()));
    await selectPhoto();
    component.setTargetType('pixel_quilt');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Width (squares)');
    expect(el.textContent).toContain('2½" finished (cut 3")');
    component.setQuiltSquare(1.5);

    await component.startConversion();
    const params = conversionsApi.create.mock.calls[0][2];
    expect(params).toMatchObject({ targetType: 'pixel_quilt', quiltSquareIn: 1.5 });
    expect(params).not.toHaveProperty('tileSizeMm');
  });

  it('shows an error if starting the upload fails', async () => {
    conversionsApi.create.mockReturnValueOnce(throwError(() => new Error('network down')));
    await selectPhoto();
    await component.startConversion();
    expect(component['phase']()).toBe('failed');
    expect(component['errorMessage']()).toContain('try again');
  });

  describe('polling', () => {
    // Photo loading is native async/await, which fakeAsync can't follow, so
    // these switch to Jest's timers only once the photo is open.
    afterEach(() => jest.useRealTimers());

    it('polls until the job completes, then opens the pattern in the editor', async () => {
      conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
      conversionsApi.get.mockReturnValue(
        of(makeJob({ status: 'completed', progress: 100, resultPatternId: 'pattern-9' })),
      );
      await selectPhoto();
      jest.useFakeTimers();
      await component.startConversion();
      jest.advanceTimersByTime(POLL_INTERVAL_MS);

      expect(router.navigate).toHaveBeenCalledWith(['/editor', 'pattern-9'], {
        queryParams: { converted: 1 },
      });
    });

    it('shows the job error when the job fails', async () => {
      conversionsApi.create.mockReturnValueOnce(of({ jobId: 'job-1' }));
      conversionsApi.get.mockReturnValue(
        of(makeJob({ status: 'failed', error: 'Unsupported image' })),
      );
      await selectPhoto();
      jest.useFakeTimers();
      await component.startConversion();
      jest.advanceTimersByTime(POLL_INTERVAL_MS);

      expect(component['phase']()).toBe('failed');
      expect(component['errorMessage']()).toBe('Unsupported image');
    });
  });

  describe('live preview', () => {
    class FakeWorker implements PreviewWorker {
      readonly sent: PreviewRequest[] = [];
      onmessage: ((event: MessageEvent<PreviewResponse>) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      terminate = jest.fn();
      postMessage(message: PreviewRequest): void {
        this.sent.push(message);
      }
      /** Ids of the preview jobs sent, oldest first. */
      jobIds(): number[] {
        return this.sent.flatMap((m) => (m.type === 'preview' ? [m.jobId] : []));
      }
      lastJobId(): number {
        return this.jobIds()[this.jobIds().length - 1];
      }
      reply(message: PreviewResponse): void {
        this.onmessage?.({ data: message } as MessageEvent<PreviewResponse>);
      }
    }

    const palette: PaletteEntry[] = [
      {
        index: 0,
        symbol: 'A',
        color: {
          code: '321',
          name: 'Red',
          hex: '#c72b3b',
          rgb: { r: 199, g: 43, b: 59 },
          lab: { l: 44, a: 61, b: 30 },
        },
      },
    ];
    const result = (jobId: number): PreviewResponse => ({
      type: 'result',
      jobId,
      width: 2,
      height: 1,
      palette,
      cells: new Int16Array([0, 0]),
      ms: 40,
    });

    let worker: FakeWorker;

    /** A converter whose browser can run the preview worker. */
    async function liveComponent(adviceDebounceMs = 0): Promise<void> {
      worker = new FakeWorker();
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ConverterComponent],
        providers: [
          { provide: ConversionsApiService, useValue: conversionsApi },
          { provide: ColorSetsApiService, useValue: colorSetsApi },
          { provide: Router, useValue: router },
          { provide: ANALYSIS_DEBOUNCE_MS, useValue: 0 },
          { provide: ADVICE_DEBOUNCE_MS, useValue: adviceDebounceMs },
          { provide: PREVIEW_DEBOUNCE_MS, useValue: 0 },
          { provide: PREVIEW_WORKER_FACTORY, useValue: () => worker },
        ],
      }).compileComponents();
      fixture = TestBed.createComponent(ConverterComponent);
      fixture.componentRef.setInput('projectId', 'proj-1');
      component = fixture.componentInstance;
      fixture.detectChanges();
      await selectPhoto();
    }

    beforeEach(() => {
      HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    });

    it('converts in the browser while the pattern is shown, once per burst of changes', async () => {
      await liveComponent();
      component.setColorCount(5);
      await settle();
      expect(worker.sent).toEqual([]); // photo shown: nothing to draw

      component.setPreviewMode('pattern');
      component.setColorCount(10);
      component.setColorCount(12);
      component.setDither('full');
      await settle();
      expect(worker.sent.map((m) => m.type)).toEqual(['image', 'preview']);
      expect(worker.sent[1]).toMatchObject({
        settings: { colorCount: 12, dither: 'full', width: 60, height: 40 },
      });
      // the photo as it will be converted, at screen size
      expect(worker.sent[0]).toMatchObject({ type: 'image', width: 300, height: 200 });

      worker.reply(result(worker.lastJobId()));
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('Preview');
      expect(text).toContain('1 colours');
      expect(fixture.nativeElement.querySelector('sc-pattern-thumbnail')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('.converter-page__pattern-preview img'),
      ).toBeNull();
    });

    it('compares colour counts side by side on a second worker, and picks one', async () => {
      await liveComponent();
      const compareWorker = new FakeWorker();
      // The first worker draws the main preview; the comparison asks for its own.
      const factory = jest.fn().mockReturnValueOnce(compareWorker);
      (component as unknown as { previewWorkerFactory: () => PreviewWorker }).previewWorkerFactory =
        factory;
      component.setPreviewMode('pattern');
      component.setColorCount(16);
      await settle();
      worker.reply(result(worker.lastJobId()));
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('[data-testid="compare-colours"]');
      expect(button.textContent).toContain('Compare colour counts');
      component.toggleCompare();
      await settle();
      const job = compareWorker.sent.find((m) => m.type === 'preview');
      expect(job).toMatchObject({ compareCounts: [8, 16, 32] });

      const jobId = compareWorker.lastJobId();
      compareWorker.reply({
        ...(result(jobId) as PreviewResultMessage),
        variants: [8, 16, 32].map((colorCount) => ({
          colorCount,
          palette,
          cells: new Int16Array([0, 0]),
        })),
      });
      fixture.detectChanges();
      const items = fixture.nativeElement.querySelectorAll('.converter-page__compare-item');
      expect(items).toHaveLength(3);
      expect(items[1].textContent).toContain('Your choice');
      expect(items[2].textContent).toContain('Use 32');

      component.useCompareCount(32);
      expect(component['colorCount']()).toBe(32);
      component.toggleCompare();
      expect(component['comparison']()).toBeNull();
    });

    it('only sends the photo again after it was edited', async () => {
      await liveComponent();
      component.setPreviewMode('pattern');
      await settle();
      component.setColorCount(30);
      await settle();
      expect(worker.sent.map((m) => m.type)).toEqual(['image', 'preview', 'preview']);
      component.setAdjustment('brightness', 20);
      await settle();
      expect(worker.sent.map((m) => m.type)).toEqual([
        'image',
        'preview',
        'preview',
        'image',
        'preview',
      ]);
    });

    it('ignores a preview that is out of date by the time it arrives', async () => {
      await liveComponent();
      component.setPreviewMode('pattern');
      await settle();
      component.setColorCount(40);
      await settle();
      const [older, newer] = worker.jobIds();
      expect(newer).toBeGreaterThan(older);

      worker.reply(result(older));
      expect(component['livePreview']()).toBeNull();
      expect(component['livePreviewState']()).toBe('loading');
      worker.reply(result(newer));
      expect(component['livePreview']()).not.toBeNull();
      expect(component['livePreviewState']()).toBe('ready');
    });

    it('drops a preview that finishes after the photo was cleared', async () => {
      await liveComponent();
      component.setPreviewMode('pattern');
      await settle();
      component.reset();
      worker.reply(result(worker.lastJobId()));
      expect(component['livePreview']()).toBeNull();
    });

    it('checks the photo on the server only after a longer pause, for the advice', async () => {
      await liveComponent(40);
      await new Promise((resolve) => setTimeout(resolve, 60));
      conversionsApi.analyze.mockClear();
      component.setPreviewMode('pattern');
      component.setColorCount(10);
      await settle();
      expect(worker.jobIds()).toHaveLength(1); // the preview is already on its way
      expect(conversionsApi.analyze).not.toHaveBeenCalled();
      component.setColorCount(11);
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(conversionsApi.analyze).toHaveBeenCalledTimes(1);
      expect(conversionsApi.analyze.mock.calls[0][1]).toMatchObject({ colorCount: 11 });
    });

    it("falls back to the server's preview when the worker fails", async () => {
      await liveComponent();
      await settle();
      component.setPreviewMode('pattern');
      await settle();
      conversionsApi.analyze.mockClear();
      worker.reply({
        type: 'error',
        jobId: worker.lastJobId(),
        message: 'OffscreenCanvas 2D is not available',
      });
      expect(worker.terminate).toHaveBeenCalled();
      expect(component['livePreviewAvailable']()).toBe(false);
      await settle();
      expect(conversionsApi.analyze).toHaveBeenCalledTimes(1);
      fixture.detectChanges();
      const img = fixture.nativeElement.querySelector('.converter-page__pattern-preview img');
      expect(img?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    });
  });

  it("shows the server's preview where the browser can't run the worker", async () => {
    await selectPhoto();
    await settle();
    component.setPreviewMode('pattern');
    fixture.detectChanges();
    expect(component['livePreviewAvailable']()).toBe(false);
    const img = fixture.nativeElement.querySelector('.converter-page__pattern-preview img');
    expect(img?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(fixture.nativeElement.textContent).toContain('Thread colours, 20 used.');
  });

  describe('colours: craft default or one of my sets', () => {
    const shelf = {
      id: 'set-1',
      userId: 'user-1',
      name: 'Shelf yarn',
      colors: [
        { code: 'Y1', name: 'Poppy', hex: '#D02020' },
        { name: 'Cream', hex: '#F4EEDC' },
      ],
      createdAt: '',
      updatedAt: '',
    };

    async function withSets(): Promise<HTMLSelectElement> {
      colorSetsApi.list.mockReturnValue(of([shelf]));
      fixture = TestBed.createComponent(ConverterComponent);
      fixture.componentRef.setInput('projectId', 'proj-1');
      component = fixture.componentInstance;
      fixture.detectChanges();
      await selectPhoto();
      return (fixture.nativeElement as HTMLElement).querySelector(
        'select[name="colorSet"]',
      ) as HTMLSelectElement;
    }

    it('defaults to the craft colours and sends no colorSetId', async () => {
      const select = await withSets();
      expect(select.value).toBe('');
      expect(select.options[0].textContent).toContain('DMC thread colours');
      expect(component['conversionParams']()).not.toHaveProperty('colorSetId');
    });

    it('lists my sets and sends the chosen one to the advisor and the conversion', async () => {
      const select = await withSets();
      expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual([
        'DMC thread colours',
        'Shelf yarn (2 colours)',
      ]);

      select.value = 'set-1';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await settle();
      expect(fixture.nativeElement.textContent).toContain('Only the 2 colours in "Shelf yarn"');
      expect(conversionsApi.analyze).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ colorSetId: 'set-1' }),
      );

      conversionsApi.create.mockReturnValueOnce(new Subject());
      await component.startConversion();
      expect(conversionsApi.create).toHaveBeenCalledWith(
        'proj-1',
        expect.any(File),
        expect.objectContaining({ colorSetId: 'set-1', targetType: 'cross_stitch' }),
        'cat.png',
      );
    });

    it('names the bead line as the default for fuse beads', async () => {
      const select = await withSets();
      component.setTargetType('fuse_bead');
      fixture.detectChanges();
      expect(select.options[0].textContent).toMatch(/Perler.*colours/);
    });

    it('still works when my sets cannot be loaded', async () => {
      colorSetsApi.list.mockReturnValue(throwError(() => new Error('offline')));
      fixture = TestBed.createComponent(ConverterComponent);
      fixture.componentRef.setInput('projectId', 'proj-1');
      fixture.detectChanges();
      expect(fixture.componentInstance['colorSets']()).toEqual([]);
    });
  });

  describe('describe a design', () => {
    const design = {
      title: 'Sleepy fox',
      width: 24,
      height: 16,
      colors: [
        { key: 'A', hex: '#FFFFFF', name: 'white' },
        { key: 'B', hex: '#E07020', name: 'orange' },
        { key: 'C', hex: '#202020', name: 'black' },
      ],
      pngBase64: btoa('png-bytes'),
    };

    it('is not offered unless the server has it switched on', () => {
      expect(fixture.nativeElement.querySelector('sc-describe-design')).toBeNull();
    });

    it('is offered on the first screen when switched on', () => {
      conversionsApi.textDesignStatus.mockReturnValue(of({ enabled: true }));
      fixture = TestBed.createComponent(ConverterComponent);
      fixture.componentRef.setInput('projectId', 'proj-1');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('sc-describe-design')).not.toBeNull();
      expect(fixture.nativeElement.textContent).toContain(
        "sends your description to Anthropic's AI",
      );
    });

    it('opens the design like a photo, set to keep every cell as drawn', async () => {
      loadImage.mockResolvedValue(photo(24, 16));
      await component.onDesigned({
        file: new File(['png'], 'Sleepy-fox.png', { type: 'image/png' }),
        design,
        targetType: 'fuse_bead',
        description: 'a sleepy fox',
      });
      fixture.detectChanges();
      expect(component['phase']()).toBe('configure');
      expect(component['targetType']()).toBe('fuse_bead');
      expect([component['width'](), component['height']()]).toEqual([24, 16]);
      expect(component['colorCount']()).toBe(3);
      expect(component['dither']()).toBe('none');
      expect(component['cleanup']()).toBe(false);
      const note = fixture.nativeElement.querySelector('[data-testid="ai-design-note"]');
      expect(note.textContent).toContain('Sleepy fox');
      expect(note.textContent).toContain('a sleepy fox');
    });

    it('drops the AI note when a real photo is chosen instead', async () => {
      loadImage.mockResolvedValue(photo(24, 16));
      await component.onDesigned({
        file: new File(['png'], 'x.png', { type: 'image/png' }),
        design,
        targetType: 'cross_stitch',
        description: 'a fox',
      });
      await selectPhoto();
      expect(fixture.nativeElement.querySelector('[data-testid="ai-design-note"]')).toBeNull();
    });
  });
});
