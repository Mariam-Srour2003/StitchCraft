import { TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  InjectionToken,
  input,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  catchError,
  debounce,
  from,
  interval,
  map,
  of,
  Subject,
  switchMap,
  takeWhile,
  timer,
} from 'rxjs';

import {
  BEAD_CATALOGUES,
  colorSetCatalogue,
  craftLattice,
  craftProfile,
  DEFAULT_BEAD_CATALOGUE_ID,
  DEFAULT_GROUT_MM,
  DEFAULT_QUILT_SQUARE_IN,
  DEFAULT_TILE_SIZE_MM,
  defaultColorCount,
  formatInches,
  BASEPLATE_SIZES,
  DEFAULT_BASEPLATE_STUDS,
  MOSAIC_MATERIAL_OPTIONS,
  mosaicSizeLabel,
  MOSAIC_MATERIALS,
  MOSAIC_TILE_SIZES_MM,
  QUILT_SQUARE_SIZES_IN,
} from '@hobbygrid/color';
import {
  AdviceFix,
  AnalyzeImageParams,
  BeadStitch,
  BoardShape,
  ColorSet,
  hasLatticeOutline,
  isOffsetLattice,
  latticeCellCount,
  latticeHeightFor,
  latticeWidthFor,
  DitherMode,
  ImageAnalysis,
  MAX_PATTERN_DIMENSION,
  PatternType,
  RelativeBox,
  VisionAdvice,
  MosaicMaterial,
} from '@hobbygrid/types';

import { encodeJpeg, encodePng, loadImageFile } from '@app/core/browser/image-io';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import {
  ConversionsApiService,
  CreateConversionParams,
} from '@app/data-access/conversions-api.service';
import {
  applyEdits,
  applyPreview,
  centeredBox,
  composeCrop,
  downscale,
  editedAspect,
  hasEdits,
  hasTransparency,
  NO_EDITS,
  PhotoAdjustments,
  PhotoEdits,
  RgbaImage,
  Rotation,
} from '@app/domain/image/image-ops';
import {
  boardShapeOptions,
  cellAspectFor,
  cellNoun,
  CRAFT_CHOICES,
  craftChoiceFor,
  gaugeFor,
  gaugeLabels,
  paletteNote,
  patternBoardShape,
  patternStitch,
  rowsForWidth,
  shapedBoardSize,
  styleLabel,
  stitchOptions,
  usesBeads,
  widthForRows,
} from '@app/domain/pattern/pattern-rules';
import { PatternThumbnail } from '@app/shared/pattern/pattern-thumbnail';
import { Button } from '@app/shared/ui/button/button';
import { currentLanguage, translate, translateOptions } from '@app/core/i18n/language';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { FileDrop } from '@app/shared/ui/file-drop/file-drop';
import { IconButton } from '@app/shared/ui/icon-button/icon-button';
import { Progress } from '@app/shared/ui/progress/progress';
import {
  SegmentedToggle,
  SegmentedToggleOption,
} from '@app/shared/ui/segmented-toggle/segmented-toggle';
import { SizeReadout } from '@app/shared/ui/size-readout/size-readout';
import { Slider } from '@app/shared/ui/slider/slider';

import { LivePreview, LivePreviewClient } from './live-preview/live-preview-client';
import { compareColourCounts } from './live-preview/preview-protocol';
import { PREVIEW_WORKER_FACTORY } from './live-preview/preview-worker-factory';
import { AdviceState, PhotoAdvice } from './photo-advice/photo-advice';
import { FaceMarker, PhotoCropper } from './photo-cropper/photo-cropper';
import { DescribeDesign, DesignedImage } from './describe-design/describe-design';

/** One option per craft; crochet's styles are a second choice under it. */
const CRAFT_OPTIONS: SegmentedToggleOption<string>[] = CRAFT_CHOICES.map((choice) => ({
  value: choice.id,
  label: choice.label,
}));

const DITHER_OPTIONS: SegmentedToggleOption<DitherMode>[] = [
  { value: 'none', label: 'Off' },
  { value: 'light', label: 'Light' },
  { value: 'full', label: 'Full' },
];

/** Blending suits crafts placed piece by piece; stitching wants solid areas. */
function defaultDither(type: PatternType): DitherMode {
  return craftProfile(type).converter.defaultDither;
}

/** Bead lines to convert into, e.g. "Hama Midi (5 mm)". */
const BEAD_LINE_OPTIONS = BEAD_CATALOGUES.map((c) => ({
  id: c.id,
  label: `${c.line} (${c.beadSizeMm} mm)`,
}));

/** Tile sizes for a mosaic, e.g. "20 mm". */
const TILE_SIZE_OPTIONS = MOSAIC_TILE_SIZES_MM.map((mm) => ({ value: mm, label: `${mm} mm` }));

/** Finished square sizes for a pixel quilt, e.g. 2½" (cut 3"). */
const QUILT_SQUARE_OPTIONS = QUILT_SQUARE_SIZES_IN.map((inches) => ({
  value: inches,
  label: `${formatInches(inches)}" finished (cut ${formatInches(inches + 0.5)}")`,
}));

type CropShape = 'free' | 'square' | 'landscape' | 'portrait';
const CROP_SHAPE_OPTIONS: SegmentedToggleOption<CropShape>[] = [
  { value: 'free', label: 'Free' },
  { value: 'square', label: 'Square' },
  { value: 'landscape', label: '4:3' },
  { value: 'portrait', label: '3:4' },
];
const CROP_ASPECT: Record<CropShape, number | null> = {
  free: null,
  square: 1,
  landscape: 4 / 3,
  portrait: 3 / 4,
};

type PreviewMode = 'photo' | 'pattern';
const PREVIEW_OPTIONS: SegmentedToggleOption<PreviewMode>[] = [
  { value: 'photo', label: 'Photo' },
  { value: 'pattern', label: 'Pattern preview' },
];

export const POLL_INTERVAL_MS = 1200;

/**
 * How long settings must sit still before the photo is re-checked, when the
 * server check also draws the pattern preview (no live preview).
 */
export const ANALYSIS_DEBOUNCE_MS = new InjectionToken<number>('ANALYSIS_DEBOUNCE_MS', {
  factory: () => 700,
});

/**
 * With the live preview drawing the pattern, the server check is only for
 * its advice (faces, warnings, suggestions), so it waits for a real pause
 * rather than following a slider.
 */
export const ADVICE_DEBOUNCE_MS = new InjectionToken<number>('ADVICE_DEBOUNCE_MS', {
  factory: () => 800,
});

/** How long settings must sit still before the live preview is redrawn. */
export const PREVIEW_DEBOUNCE_MS = new InjectionToken<number>('PREVIEW_DEBOUNCE_MS', {
  factory: () => 150,
});

/** Edited photos are converted from a copy this big (long side): 4+ px per stitch at the 500 max. */
const WORKING_SIZE = 2000;
/** On-screen copy, kept small so sliders stay smooth. */
const DISPLAY_SIZE = 900;
/** Uploads above this are re-encoded from the working copy (the API accepts up to 15 MB). */
const MAX_ORIGINAL_UPLOAD = 12 * 1024 * 1024;

type ConverterPhase = 'select' | 'loading' | 'configure' | 'converting' | 'failed';

const clampDimension = (n: number) =>
  Math.max(1, Math.min(MAX_PATTERN_DIMENSION, Math.round(n) || 1));

@Component({
  selector: 'sc-converter',
  standalone: true,
  imports: [
    TranslatePipe,
    TitleCasePipe,
    Button,
    DescribeDesign,
    FileDrop,
    IconButton,
    PhotoAdvice,
    PatternThumbnail,
    PhotoCropper,
    Progress,
    SegmentedToggle,
    SizeReadout,
    Slider,
  ],
  templateUrl: './converter.component.html',
  styleUrl: './converter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConverterComponent {
  readonly projectId = input.required<string>();

  private readonly conversionsApi = inject(ConversionsApiService);
  private readonly colorSetsApi = inject(ColorSetsApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly analysisDebounceMs = inject(ANALYSIS_DEBOUNCE_MS);
  private readonly adviceDebounceMs = inject(ADVICE_DEBOUNCE_MS);
  private readonly previewDebounceMs = inject(PREVIEW_DEBOUNCE_MS);
  private readonly previewWorkerFactory = inject(PREVIEW_WORKER_FACTORY);

  protected readonly craftOptions = translateOptions(CRAFT_OPTIONS);
  protected readonly ditherOptions = translateOptions(DITHER_OPTIONS);
  protected readonly beadLineOptions = BEAD_LINE_OPTIONS;
  protected readonly tileSizeOptions = TILE_SIZE_OPTIONS;
  /** Mosaic materials: tiles, building bricks, puzzle cubes, sticky notes (#59). */
  protected readonly mosaicMaterialOptions = MOSAIC_MATERIAL_OPTIONS;
  protected readonly mosaicSizeLabel = mosaicSizeLabel;
  protected readonly baseplateOptions = BASEPLATE_SIZES;
  protected readonly quiltSquareOptions = QUILT_SQUARE_OPTIONS;
  protected readonly cropShapeOptions = translateOptions(CROP_SHAPE_OPTIONS);
  protected readonly previewOptions = translateOptions(PREVIEW_OPTIONS);
  protected readonly maxDimension = MAX_PATTERN_DIMENSION;

  protected readonly phase = signal<ConverterPhase>('select');
  protected readonly selectedFile = signal<File | null>(null);
  /** Decoded photo (upright), up to WORKING_SIZE. */
  private readonly working = signal<RgbaImage | null>(null);
  /** Smaller copy for the screen. */
  private readonly display = signal<RgbaImage | null>(null);

  protected readonly edits = signal<PhotoEdits>(NO_EDITS);
  protected readonly cropShape = signal<CropShape>('free');
  protected readonly previewMode = signal<PreviewMode>('photo');

  protected readonly targetType = signal<PatternType>('cross_stitch');
  protected readonly width = signal(60);
  protected readonly height = signal(60);
  protected readonly keepProportions = signal(true);
  protected readonly colorCount = signal(defaultColorCount('cross_stitch'));
  protected readonly enhance = signal(false);
  protected readonly cleanup = signal(true);
  protected readonly dither = signal<DitherMode>('none');
  protected readonly beadCatalogueId = signal(DEFAULT_BEAD_CATALOGUE_ID);
  /** Pixel art: crisp edges, no blending, no cleanup; one cell per sprite pixel if wanted. */
  protected readonly pixelArt = signal(false);
  /** The photo has a transparent background (which becomes empty cells). */
  private readonly transparentPhoto = signal(false);
  /** Knitting: the knitter's gauge (unset means the craft's default). */
  protected readonly stitchGauge = signal<number | undefined>(undefined);
  protected readonly rowGauge = signal<number | undefined>(undefined);
  /** Stitches and rows per 10 cm for crafts sized by gauge; null otherwise. */
  protected readonly gauge = computed(() =>
    gaugeFor(this.targetType(), { stitchGauge: this.stitchGauge(), rowGauge: this.rowGauge() }),
  );
  /**
   * One cell's width / height. Knit stitches are wider than tall, so a photo
   * needs more rows than its proportions alone suggest, or the knit comes
   * out squashed.
   */
  protected readonly cellAspect = computed(() =>
    cellAspectFor(this.targetType(), {
      stitchGauge: this.stitchGauge(),
      rowGauge: this.rowGauge(),
    }),
  );
  /** The craft (family) chosen: crochet for every crochet style. */
  protected readonly craft = computed(() => craftChoiceFor(this.targetType()));
  /** Style options for a craft with several (crochet: C2C, tapestry, filet); empty otherwise. */
  protected readonly styleOptions = computed<SegmentedToggleOption<PatternType>[]>(() => {
    const types = this.craft().types;
    return types.length > 1
      ? types.map((type) => ({ value: type, label: translate(styleLabel(type) ?? type) }))
      : [];
  });
  /** Labels and hint for the gauge fields (stitches, C2C tiles or filet blocks). */
  protected readonly gaugeText = computed(() => gaugeLabels(this.targetType()));
  /** Filet: the photo is cut into filled blocks and open mesh instead of matched to colours. */
  protected readonly twoLevel = computed(
    () => craftProfile(this.targetType()).converter.twoLevel !== null,
  );
  /** Filet: the brightness cut-off (0-255), or undefined for automatic (Otsu's method). */
  protected readonly filetThreshold = signal<number | undefined>(undefined);
  /** Shown when the craft's colours are only a reference (knitting: any yarn). */
  protected readonly paletteNote = computed(() => paletteNote(this.targetType()));
  /** The pattern preview has one pixel per cell; stretch it back to the cells' shape. */
  protected readonly previewAspect = computed(() => {
    const preview = this.analysis()?.preview;
    return preview ? (preview.width * this.cellAspect()) / preview.height : null;
  });
  /** The user's own colour sets, for the "Colours" choice. */
  protected readonly colorSets = signal<ColorSet[]>([]);
  /** '' = the craft's own colours (DMC thread or the bead line); otherwise a colour set id. */
  protected readonly colorSetId = signal('');
  /** The chosen craft may be converted with the user's own colours. */
  protected readonly allowsCustomColors = computed(
    () => craftProfile(this.targetType()).allowsCustomColors,
  );
  /** The colour set in use, if any (only for crafts that allow one). */
  protected readonly chosenColorSet = computed(() => {
    const id = this.colorSetId();
    if (!id || !this.allowsCustomColors()) return null;
    return this.colorSets().find((s) => s.id === id) ?? null;
  });
  /** What "the craft's own colours" means for the chosen craft. */
  protected readonly defaultColoursLabel = computed(() => {
    if (!this.usesBeads()) return 'DMC thread colours';
    const line = BEAD_LINE_OPTIONS.find((l) => l.id === this.beadCatalogueId());
    return translate('{line} colours', { line: line?.label ?? translate('Bead line') });
  });
  /** Bead weaving: peyote or brick (ignored by other crafts). */
  protected readonly beadStitch = signal<BeadStitch>('peyote');
  /** The chosen craft's stitches (peyote, brick); empty for square-grid crafts. */
  protected readonly stitchChoices = computed<SegmentedToggleOption<BeadStitch>[]>(() =>
    translateOptions(stitchOptions(this.targetType())),
  );
  /** The craft's own stitch for the chosen one, or null for square-grid crafts. */
  private readonly chosenStitch = computed(() =>
    patternStitch(this.targetType(), { beadStitch: this.beadStitch() }),
  );
  /** Fuse beads: square, hexagon or round pegboard (ignored by other crafts). */
  protected readonly boardShape = signal<BoardShape>('square');
  /** The chosen craft's pegboard shapes; empty for crafts without pegboards. */
  protected readonly boardChoices = computed<SegmentedToggleOption<BoardShape>[]>(() =>
    translateOptions(boardShapeOptions(this.targetType())),
  );
  /** The craft's own board for the chosen shape, or null for crafts without pegboards. */
  private readonly chosenBoard = computed(() =>
    patternBoardShape(this.targetType(), { boardShape: this.boardShape() }),
  );
  /** Square cells, staggered seed beads with their shape, or a shaped pegboard's hex pegs. */
  private readonly lattice = computed(() =>
    craftLattice(this.targetType(), {
      beadStitch: this.chosenStitch() ?? undefined,
      boardShape: this.chosenBoard() ?? undefined,
    }),
  );
  /** One hexagon or round pegboard: sized by pegs across, the photo cropped to it. */
  protected readonly shapedBoard = computed(() => hasLatticeOutline(this.lattice()));
  /** Pegs the chosen hexagon or round board really has. */
  protected readonly boardPegCount = computed(() =>
    latticeCellCount(this.lattice(), this.width(), this.height()),
  );
  /** Mosaics: tile side and grout gap in mm. */
  protected readonly tileSizeMm = signal(DEFAULT_TILE_SIZE_MM);
  protected readonly groutMm = signal(DEFAULT_GROUT_MM);
  /** Mosaics: what the pieces are, and (bricks) the baseplate size in studs. */
  protected readonly mosaicMaterial = signal<MosaicMaterial>('tile');
  protected readonly baseplateStuds = signal(DEFAULT_BASEPLATE_STUDS);
  protected readonly mosaicMaterialSpec = computed(() => MOSAIC_MATERIALS[this.mosaicMaterial()]);
  /** Pixel quilts: finished square side in inches. */
  protected readonly quiltSquareIn = signal(DEFAULT_QUILT_SQUARE_IN);
  /** How the chosen craft is sized: tile pickers for mosaics, square sizes for quilts. */
  protected readonly sizing = computed(() => craftProfile(this.targetType()).sizing);
  /** What one cell is, for the size labels: stitches, drills or beads. */
  protected readonly cellWord = computed(() => cellNoun(this.targetType()).toLowerCase());
  /** The chosen craft matches against a bead line, so the bead-line picker shows. */
  protected readonly usesBeads = computed(() => usesBeads(this.targetType()));
  /** The chosen craft may blend colours (paint by number may not). */
  protected readonly allowsBlending = computed(
    () => craftProfile(this.targetType()).converter.allowsDither,
  );
  /**
   * Pixel art that is an exact upscale of a smaller sprite: the sprite's own
   * size, found by the photo check.
   */
  protected readonly spriteSize = computed(() =>
    this.pixelArt() ? (this.analysis()?.spriteSize ?? null) : null,
  );
  /** The pattern is already one cell per sprite pixel. */
  protected readonly usingSpriteSize = computed(() => {
    const sprite = this.spriteSize();
    return !!sprite && sprite.width === this.width() && sprite.height === this.height();
  });
  /** Once the user picks a blending level, changing pattern type stops resetting it. */
  private ditherChosen = false;
  /**
   * "Focus colours on faces" as the user set it, or null to leave it to the
   * craft's default (on for all but paint by number).
   */
  protected readonly focusFaces = signal<boolean | null>(null);
  protected readonly focusFacesChecked = computed(
    () => this.focusFaces() ?? craftProfile(this.targetType()).converter.focusFacesByDefault,
  );
  /** The photo check found a face, so focusing colours on faces would change something. */
  protected readonly hasFaces = computed(() => (this.analysis()?.faces.length ?? 0) > 0);
  /** When the palette only stands in for the craft's own yarn, a note saying so. */
  protected readonly colourNote = computed(
    () => craftProfile(this.targetType()).colourNote ?? null,
  );
  /** Likewise for the number of colours (latch hook starts lower than the rest). */
  private colorCountChosen = false;

  protected readonly analysis = signal<ImageAnalysis | null>(null);
  protected readonly analysisState = signal<AdviceState>('idle');
  /** The crop the current analysis was made on - face boxes are relative to it. */
  private analyzedCrop: RelativeBox | null = null;
  private readonly analysisRequests = new Subject<number>();
  /**
   * Bumped on every change that makes the current check out of date. A
   * response for an older generation is dropped: it may arrive while the
   * next check is still waiting out its debounce, and must not show as
   * current (or put an earlier photo's faces on this one).
   */
  private analysisGeneration = 0;

  /** Optional AI second opinion: only offered when the server has it switched on. */
  protected readonly visionEnabled = signal(false);
  protected readonly visionAdvice = signal<VisionAdvice | null>(null);
  protected readonly visionState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  protected readonly visionError = signal('');
  /** "Describe a design" is offered only when the server has it switched on. */
  protected readonly textDesignEnabled = signal(false);
  /** Set while the photo being configured is an AI design (title and the words it came from). */
  protected readonly aiDesign = signal<{ title: string; description: string } | null>(null);
  /** True once the photo or settings changed after the AI looked. */
  protected readonly visionStale = signal(false);
  /** Which photo the pending/received AI advice belongs to. */
  private visionFile: File | null = null;

  /**
   * The pattern preview, converted in a web worker by the same code as the
   * server. Null where the browser can't run it: the server check's preview
   * is shown instead, as before.
   */
  private livePreviewClient: LivePreviewClient | null = null;
  protected readonly livePreviewAvailable = signal(false);
  protected readonly livePreview = signal<LivePreview | null>(null);
  protected readonly livePreviewState = signal<'idle' | 'loading' | 'ready'>('idle');
  private readonly previewRequests = new Subject<void>();
  /**
   * Colour comparison: the same photo at fewer and more colours, side by
   * side, so people can see what more colours buy before they choose. It has
   * its own worker, so the main preview isn't held up.
   */
  private compareClient: LivePreviewClient | null = null;
  protected readonly compareOpen = signal(false);
  protected readonly comparison = signal<LivePreview | null>(null);
  protected readonly comparisonState = signal<'idle' | 'loading' | 'ready'>('idle');
  /** The counts the comparison shows: half, the chosen count and double. */
  protected readonly compareCounts = computed(() =>
    compareColourCounts(
      this.colorCount(),
      2,
      Math.min(60, this.chosenColorSet()?.colors.length ?? 60),
    ),
  );
  /** The photo as it will be converted, at screen size: what the preview converts. */
  private readonly previewSource = computed(() => {
    const display = this.display();
    return display ? applyEdits(display, this.edits()) : null;
  });

  protected readonly progress = signal(0);
  protected readonly statusMessage = signal('');
  protected readonly errorMessage = signal('');

  /** Rotated, flipped and adjusted (not cropped) - what the crop box is drawn over. */
  protected readonly previewImage = computed(() => {
    const display = this.display();
    return display ? applyPreview(display, this.edits()) : null;
  });

  protected readonly cropAspect = computed(() => CROP_ASPECT[this.cropShape()]);

  /** Faces from the last photo check, mapped onto the uncropped photo. */
  protected readonly faceMarkers = computed<FaceMarker[]>(() => {
    const analysis = this.analysis();
    if (!analysis || this.analysisState() !== 'ready') return [];
    return analysis.faces.map((face) => ({
      box: composeCrop(this.analyzedCrop, face.box),
      label: `${face.stitchHeight} st`,
      tone: face.stitchHeight >= 18 ? 'good' : face.stitchHeight >= 10 ? 'warning' : 'problem',
    }));
  });

  protected readonly adjustments = computed(() => this.edits().adjust);
  protected readonly isEdited = computed(() => hasEdits(this.edits()));

  /** One cached upload per set of edits, so checking and converting reuse it. */
  private uploadCache: { edits: PhotoEdits; png: boolean; blob: Promise<Blob> } | null = null;

  constructor() {
    this.conversionsApi
      .visionAdviceStatus()
      .pipe(
        catchError(() => of({ enabled: false })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ enabled }) => this.visionEnabled.set(enabled));

    this.startLivePreview();

    this.colorSetsApi
      .list()
      .pipe(
        catchError(() => of([] as ColorSet[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((sets) => this.colorSets.set(sets));
    this.conversionsApi
      .textDesignStatus()
      .pipe(
        catchError(() => of({ enabled: false })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ enabled }) => this.textDesignEnabled.set(enabled));

    this.analysisRequests
      .pipe(
        debounce(() =>
          timer(this.livePreviewAvailable() ? this.adviceDebounceMs : this.analysisDebounceMs),
        ),
        switchMap((generation) => {
          const file = this.selectedFile();
          if (!file) return of(null);
          const crop = this.edits().crop;
          const params = this.conversionParams();
          return from(this.photoForUpload()).pipe(
            switchMap((blob) => this.conversionsApi.analyze(blob, params)),
            map((analysis) => ({ analysis, crop, generation })),
            catchError(() => of({ error: true as const, generation })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (result === null || result.generation !== this.analysisGeneration) return;
        if ('error' in result) {
          this.analysisState.set('error');
          return;
        }
        this.analyzedCrop = result.crop;
        this.analysis.set(result.analysis);
        this.analysisState.set('ready');
      });
  }

  // --- photo ---------------------------------------------------------------

  async onFilesSelected(files: File[]): Promise<void> {
    const file = files[0];
    if (!file) return;
    this.aiDesign.set(null);
    this.phase.set('loading');
    try {
      const working = await loadImageFile(file, WORKING_SIZE);
      this.selectedFile.set(file);
      this.working.set(working);
      this.transparentPhoto.set(hasTransparency(working));
      this.display.set(downscale(working, DISPLAY_SIZE));
      this.edits.set(NO_EDITS);
      this.cropShape.set('free');
      this.previewMode.set('photo');
      this.analysis.set(null);
      this.focusFaces.set(null);
      this.clearLivePreview();
      this.clearVision();
      this.uploadCache = null;
      this.syncHeight();
      this.phase.set('configure');
      this.requestAnalysis();
    } catch {
      this.errorMessage.set("That file couldn't be opened as an image. Try a PNG, JPG or WebP.");
      this.phase.set('failed');
    }
  }

  /**
   * An AI design opens like a photo, set up to keep it exactly as drawn:
   * the design's own size (one cell per pixel), its number of colours, and
   * no blending or speck clean-up. The user can still change any setting.
   */
  async onDesigned(designed: DesignedImage): Promise<void> {
    const { design } = designed;
    this.setTargetType(designed.targetType);
    await this.onFilesSelected([designed.file]);
    if (this.phase() !== 'configure') return;
    this.aiDesign.set({ title: design.title, description: designed.description });
    this.keepProportions.set(true);
    this.width.set(clampDimension(design.width));
    this.height.set(clampDimension(design.height));
    this.colorCount.set(Math.max(2, design.colors.length));
    this.dither.set('none');
    this.ditherChosen = true;
    this.cleanup.set(false);
    this.requestAnalysis();
  }

  reset(): void {
    this.aiDesign.set(null);
    this.analysisGeneration++;
    this.selectedFile.set(null);
    this.working.set(null);
    this.display.set(null);
    this.edits.set(NO_EDITS);
    this.analysis.set(null);
    this.analysisState.set('idle');
    this.clearLivePreview();
    this.clearVision();
    this.uploadCache = null;
    this.progress.set(0);
    this.errorMessage.set('');
    this.phase.set('select');
  }

  rotate(by: 90 | -90): void {
    // A rotated crop box no longer frames the same thing; start the crop over.
    this.updateEdits((e) => ({
      ...e,
      rotation: ((((e.rotation + by) % 360) + 360) % 360) as Rotation,
      crop: null,
    }));
  }

  flip(axis: 'h' | 'v'): void {
    this.updateEdits((e) => {
      const crop = e.crop;
      const mirrored =
        crop &&
        (axis === 'h'
          ? { ...crop, x: 1 - crop.x - crop.width }
          : { ...crop, y: 1 - crop.y - crop.height });
      return axis === 'h'
        ? { ...e, flipH: !e.flipH, crop: mirrored }
        : { ...e, flipV: !e.flipV, crop: mirrored };
    });
  }

  setCrop(crop: RelativeBox | null): void {
    this.updateEdits((e) => ({ ...e, crop }));
  }

  setCropShape(shape: CropShape): void {
    this.cropShape.set(shape);
    const aspect = CROP_ASPECT[shape];
    const image = this.previewImage();
    if (aspect && image) this.setCrop(centeredBox(aspect, image.width / image.height));
  }

  setAdjustment(key: keyof PhotoAdjustments, value: number): void {
    this.updateEdits((e) => ({ ...e, adjust: { ...e.adjust, [key]: value } }));
  }

  resetEdits(): void {
    this.cropShape.set('free');
    this.updateEdits(() => NO_EDITS);
  }

  private updateEdits(change: (edits: PhotoEdits) => PhotoEdits): void {
    this.edits.update(change);
    this.syncHeight();
    this.requestAnalysis();
  }

  // --- settings ----------------------------------------------------------------

  /** Picks a craft from the craft switch: its first style for crochet. */
  setCraft(id: string): void {
    const choice = CRAFT_CHOICES.find((c) => c.id === id);
    if (!choice || choice.types.includes(this.targetType())) return;
    this.setTargetType(choice.types[0]);
  }

  setTargetType(type: PatternType): void {
    if (type !== this.targetType()) {
      // A gauge belongs to one craft: knit stitches, C2C tiles and filet blocks differ.
      this.stitchGauge.set(undefined);
      this.rowGauge.set(undefined);
    }
    this.targetType.set(type);
    if (!this.ditherChosen) this.dither.set(defaultDither(type));
    // Cell shape may differ between crafts (knit stitches), which changes the rows needed.
    this.syncHeight();
    if (!this.colorCountChosen) this.colorCount.set(defaultColorCount(type));
    this.requestAnalysis();
  }

  setBeadStitch(stitch: BeadStitch): void {
    this.beadStitch.set(stitch);
    this.syncHeight();
    this.requestAnalysis();
  }

  setTileSize(mm: number): void {
    this.tileSizeMm.set(mm);
  }

  /**
   * Bricks, puzzle cubes and sticky notes have their own piece size, gap and
   * colours, so changing the material resets those and re-checks the photo.
   */
  setMosaicMaterial(material: MosaicMaterial): void {
    const spec = MOSAIC_MATERIALS[material];
    if (!spec) return;
    this.mosaicMaterial.set(material);
    this.tileSizeMm.set(spec.defaultSizeMm);
    this.groutMm.set(spec.defaultGapMm);
    this.requestAnalysis();
  }

  setBaseplateStuds(studs: number): void {
    if (BASEPLATE_SIZES.includes(studs)) this.baseplateStuds.set(studs);
  }

  setGrout(mm: number): void {
    this.groutMm.set(Number.isFinite(mm) ? Math.max(0, Math.min(10, mm)) : DEFAULT_GROUT_MM);
  }

  setQuiltSquare(inches: number): void {
    this.quiltSquareIn.set(inches);
  }

  setBoardShape(shape: BoardShape): void {
    this.boardShape.set(shape);
    const board = shapedBoardSize(this.targetType(), shape);
    if (board) {
      // A new board shape starts at its usual size (e.g. 31 pegs across a hexagon).
      this.width.set(board.width);
      this.height.set(board.height);
    } else {
      this.syncHeight();
    }
    this.requestAnalysis();
  }

  setBeadCatalogue(id: string): void {
    this.beadCatalogueId.set(id);
    this.requestAnalysis();
  }

  /** Knitting: stitches or rows per 10 cm from the knitter's swatch. */
  setGauge(key: 'stitches' | 'rows', value: number): void {
    if (!Number.isFinite(value) || value <= 0 || value > 100) return;
    (key === 'stitches' ? this.stitchGauge : this.rowGauge).set(value);
    this.syncHeight();
    this.requestAnalysis();
  }

  /** '' for the craft's own colours, or one of the user's colour sets. */
  setColorSet(id: string): void {
    this.colorSetId.set(id);
    this.requestAnalysis();
  }

  setDither(mode: DitherMode): void {
    this.dither.set(mode);
    this.ditherChosen = true;
    this.requestAnalysis();
  }

  setWidth(value: number): void {
    this.width.set(clampDimension(value));
    this.syncHeight();
    this.requestAnalysis();
  }

  setHeight(value: number): void {
    if (this.shapedBoard()) return; // a shaped board's rows follow from its width
    this.height.set(clampDimension(value));
    if (this.keepProportions()) {
      this.width.set(
        clampDimension(
          isOffsetLattice(this.lattice())
            ? latticeWidthFor(this.lattice(), this.height(), this.photoAspect())
            : widthForRows(this.height(), this.photoAspect(), this.cellAspect()),
        ),
      );
    }
    this.requestAnalysis();
  }

  setKeepProportions(keep: boolean): void {
    this.keepProportions.set(keep);
    this.syncHeight();
    this.requestAnalysis();
  }

  /** Filet: a fixed cut-off, or undefined for automatic. */
  setFiletThreshold(value: number | undefined): void {
    this.filetThreshold.set(
      value === undefined || !Number.isFinite(value)
        ? undefined
        : Math.max(1, Math.min(254, Math.round(value))),
    );
    this.requestAnalysis();
  }

  setColorCount(value: number): void {
    this.colorCount.set(value);
    this.colorCountChosen = true;
    this.requestAnalysis();
  }

  setEnhance(on: boolean): void {
    this.enhance.set(on);
    this.requestAnalysis();
  }

  setCleanup(on: boolean): void {
    this.cleanup.set(on);
    this.requestAnalysis();
  }

  setPixelArt(on: boolean): void {
    this.pixelArt.set(on);
    this.requestAnalysis();
  }

  /** One cell per sprite pixel: the sprite's own size, exactly. */
  useSpriteSize(): void {
    const sprite = this.spriteSize();
    if (!sprite) return;
    this.width.set(clampDimension(sprite.width));
    this.height.set(clampDimension(sprite.height));
    this.requestAnalysis();
  }

  setFocusFaces(on: boolean): void {
    this.focusFaces.set(on);
    this.requestAnalysis();
  }

  /** Width / height of the photo as it will be converted. */
  private photoAspect(): number {
    const working = this.working();
    return working ? editedAspect(working.width, working.height, this.edits()) : 1;
  }

  /**
   * With "keep proportions" on, height follows width, the photo's shape and
   * the cells' shape: rows = height in cm x rows per 10 cm / 10 for knitting;
   * for seed beads as charted, so tall beads and the half-bead stagger count.
   */
  private syncHeight(): void {
    const board = shapedBoardSize(this.targetType(), this.chosenBoard() ?? undefined, this.width());
    if (board) {
      // pegs across snap to a real board (a hexagon has an odd number)
      this.width.set(clampDimension(board.width));
      this.height.set(clampDimension(board.height));
      return;
    }
    if (this.keepProportions()) {
      this.height.set(
        clampDimension(
          isOffsetLattice(this.lattice())
            ? latticeHeightFor(this.lattice(), this.width(), this.photoAspect())
            : rowsForWidth(this.width(), this.photoAspect(), this.cellAspect()),
        ),
      );
    }
  }

  // --- live preview ---------------------------------------------------------------

  setPreviewMode(mode: PreviewMode): void {
    this.previewMode.set(mode);
    this.requestPreview();
  }

  private startLivePreview(): void {
    const worker = this.previewWorkerFactory();
    if (!worker) return;
    const client = new LivePreviewClient(worker, {
      ready: (preview) => {
        this.livePreview.set(preview);
        this.livePreviewState.set('ready');
      },
      failed: () => this.stopLivePreview(),
    });
    this.livePreviewClient = client;
    this.livePreviewAvailable.set(true);
    this.destroyRef.onDestroy(() => client.dispose());
    this.previewRequests
      .pipe(
        debounce(() => timer(this.previewDebounceMs)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const source = this.previewSource();
        if (source && this.livePreviewClient) {
          const set = this.chosenColorSet();
          const catalogue = set ? colorSetCatalogue(set) : undefined;
          this.livePreviewClient.request(source, this.conversionParams(), catalogue);
          if (this.compareOpen() && !this.twoLevel()) {
            this.compareClient ??= this.startCompareClient();
            this.compareClient?.request(
              source,
              this.conversionParams(),
              catalogue,
              this.compareCounts(),
            );
          }
        }
      });
  }

  /** Opens the side-by-side colour comparison (or closes it). */
  toggleCompare(): void {
    const open = !this.compareOpen();
    this.compareOpen.set(open);
    if (!open) {
      this.compareClient?.cancel();
      this.comparison.set(null);
      this.comparisonState.set('idle');
      return;
    }
    this.requestPreview();
  }

  /** Picks one of the compared colour counts. */
  useCompareCount(count: number): void {
    this.setColorCount(count);
    this.requestPreview();
  }

  private startCompareClient(): LivePreviewClient | null {
    const worker = this.previewWorkerFactory();
    if (!worker) return null;
    const client = new LivePreviewClient(worker, {
      ready: (preview) => {
        this.comparison.set(preview);
        this.comparisonState.set('ready');
      },
      failed: () => {
        this.compareClient?.dispose();
        this.compareClient = null;
        this.compareOpen.set(false);
        this.comparison.set(null);
        this.comparisonState.set('idle');
      },
    });
    this.destroyRef.onDestroy(() => client.dispose());
    return client;
  }

  /** The worker failed: fall back to the server check's preview, as before. */
  private stopLivePreview(): void {
    this.livePreviewClient?.dispose();
    this.livePreviewClient = null;
    this.livePreviewAvailable.set(false);
    this.clearLivePreview();
    this.requestAnalysis();
  }

  /** Redraws the live preview (debounced) when it's on screen. */
  private requestPreview(): void {
    if (!this.livePreviewClient || !this.selectedFile() || this.previewMode() !== 'pattern') {
      return;
    }
    this.livePreviewState.set('loading');
    if (this.compareOpen()) this.comparisonState.set('loading');
    this.previewRequests.next();
  }

  private clearLivePreview(): void {
    this.compareClient?.cancel();
    this.comparison.set(null);
    this.comparisonState.set('idle');
    this.livePreviewClient?.cancel();
    this.livePreview.set(null);
    this.livePreviewState.set('idle');
  }

  // --- advice --------------------------------------------------------------------

  applyFix(fix: AdviceFix): void {
    switch (fix.kind) {
      case 'size':
        this.width.set(clampDimension(fix.width));
        if (this.keepProportions() || this.shapedBoard()) this.syncHeight();
        else this.height.set(clampDimension(fix.height));
        break;
      case 'colors':
        this.colorCount.set(fix.colorCount);
        this.colorCountChosen = true;
        break;
      case 'enhance':
        this.enhance.set(true);
        break;
      case 'cleanup':
        this.cleanup.set(true);
        break;
      case 'crop':
        // The advisor saw the photo as currently cropped; its box is inside that.
        this.cropShape.set('free');
        this.edits.update((e) => ({ ...e, crop: composeCrop(e.crop, fix.box) }));
        this.syncHeight();
        break;
    }
    this.requestAnalysis();
  }

  applyAllSuggestions(): void {
    const analysis = this.analysis();
    if (!analysis) return;
    // Crop first: it changes the photo's shape, which the size then follows.
    const crop = analysis.advice.find((a) => a.fix?.kind === 'crop')?.fix;
    if (crop?.kind === 'crop') {
      this.cropShape.set('free');
      this.edits.update((e) => ({ ...e, crop: composeCrop(e.crop, crop.box) }));
    }
    const { suggested } = analysis;
    if (suggested.colorCount !== this.colorCount()) this.colorCountChosen = true;
    this.colorCount.set(suggested.colorCount);
    this.enhance.set(suggested.enhance);
    this.cleanup.set(suggested.cleanup);
    this.width.set(clampDimension(suggested.width));
    if (this.keepProportions() || this.shapedBoard()) this.syncHeight();
    else this.height.set(clampDimension(suggested.height));
    this.requestAnalysis();
  }

  /**
   * Asks the AI for a second opinion on the photo as it is now. Only ever on
   * the user's request - it sends the photo to an outside model.
   */
  async askVision(): Promise<void> {
    const file = this.selectedFile();
    if (!file || this.visionState() === 'loading') return;
    this.visionFile = file;
    this.visionState.set('loading');
    this.visionError.set('');
    const params = this.conversionParams();
    let photo: Blob;
    try {
      photo = await this.photoForUpload();
    } catch {
      this.visionState.set('error');
      this.visionError.set(translate('Could not prepare the photo.'));
      return;
    }
    this.conversionsApi
      // The AI writes its second opinion in the reader's language.
      .visionAdvice(photo, { ...params, language: currentLanguage() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (advice) => {
          if (this.visionFile !== this.selectedFile()) return; // photo changed meanwhile
          this.visionAdvice.set(advice);
          this.visionStale.set(false);
          this.visionState.set('ready');
        },
        error: (error: unknown) => {
          if (this.visionFile !== this.selectedFile()) return;
          const message =
            error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
              ? translate(error.error.message)
              : translate('The AI could not look at this photo right now.');
          this.visionError.set(message);
          this.visionState.set('error');
        },
      });
  }

  private clearVision(): void {
    this.visionFile = null;
    this.visionAdvice.set(null);
    this.visionState.set('idle');
    this.visionError.set('');
    this.visionStale.set(false);
  }

  /**
   * Something changed: redraw the live preview at once (debounced ~150 ms)
   * and re-check the photo on the server once things settle.
   */
  requestAnalysis(): void {
    if (this.visionAdvice()) this.visionStale.set(true);
    if (!this.selectedFile()) return;
    this.requestPreview();
    this.analysisState.set('loading');
    this.analysisRequests.next(++this.analysisGeneration);
  }

  /** The conversion settings plus the size a mosaic or pixel quilt remembers. */
  private createParams(): CreateConversionParams {
    switch (this.sizing()) {
      case 'tile-size':
        return {
          ...this.conversionParams(),
          tileSizeMm: this.tileSizeMm(),
          groutMm: this.groutMm(),
          ...(this.mosaicMaterial() === 'brick' ? { baseplateStuds: this.baseplateStuds() } : {}),
        };
      case 'quilt-square':
        return { ...this.conversionParams(), quiltSquareIn: this.quiltSquareIn() };
      default:
        return this.conversionParams();
    }
  }

  private conversionParams(): AnalyzeImageParams {
    const focusFaces = this.focusFaces();
    const stitch = this.chosenStitch();
    return {
      targetType: this.targetType(),
      width: this.width(),
      height: this.height(),
      colorCount: this.colorCount(),
      enhance: this.enhance(),
      cleanup: this.cleanup(),
      dither: this.dither(),
      ...(this.usesBeads() ? { beadCatalogueId: this.beadCatalogueId() } : {}),
      ...(this.pixelArt() ? { pixelArt: true } : {}),
      // Unset leaves it to the server: on for faces unless paint by number.
      ...(focusFaces !== null ? { subjectWeighting: focusFaces } : {}),
      ...this.gaugeParams(),
      ...(this.chosenColorSet() ? { colorSetId: this.colorSetId() } : {}),
      ...(stitch ? { beadStitch: stitch } : {}),
      ...(this.twoLevel() && this.filetThreshold() !== undefined
        ? { filetThreshold: this.filetThreshold() }
        : {}),
      // square boards send nothing, exactly as before pegboard shapes existed
      ...(this.shapedBoard() ? { boardShape: this.chosenBoard() ?? undefined } : {}),
      // Tiles send nothing either; other mosaic materials have their own colours (#59).
      ...(this.sizing() === 'tile-size' && this.mosaicMaterial() !== 'tile'
        ? { mosaicMaterial: this.mosaicMaterial() }
        : {}),
    };
  }

  private gaugeParams(): Pick<AnalyzeImageParams, 'stitchGauge' | 'rowGauge'> {
    const gauge = this.gauge();
    return gauge ? { stitchGauge: gauge.stitches, rowGauge: gauge.rows } : {};
  }

  /**
   * The photo to send: the original file when nothing was edited (full
   * quality; the API applies its EXIF rotation), otherwise the edited
   * working copy - as a PNG for pixel art (JPEG would smear its hard edges)
   * or a transparent background (JPEG has none), else as a JPEG.
   */
  private photoForUpload(): Promise<Blob> {
    const file = this.selectedFile();
    const working = this.working();
    const edits = this.edits();
    const png = this.pixelArt() || this.transparentPhoto();
    if (!file || !working) return Promise.reject(new Error('No photo'));
    if (this.uploadCache?.edits === edits && this.uploadCache.png === png) {
      return this.uploadCache.blob;
    }
    const blob =
      !hasEdits(edits) && file.size <= MAX_ORIGINAL_UPLOAD
        ? Promise.resolve<Blob>(file)
        : png
          ? encodePng(applyEdits(working, edits))
          : encodeJpeg(applyEdits(working, edits));
    this.uploadCache = { edits, png, blob };
    return blob;
  }

  // --- convert -----------------------------------------------------------------------

  async startConversion(): Promise<void> {
    const file = this.selectedFile();
    if (!file) return;

    this.phase.set('converting');
    this.progress.set(0);
    this.statusMessage.set('Uploading…');

    let photo: Blob;
    try {
      photo = await this.photoForUpload();
    } catch {
      this.errorMessage.set('Could not prepare the photo. Please try again.');
      this.phase.set('failed');
      return;
    }

    this.conversionsApi
      .create(this.projectId(), photo, this.createParams(), file.name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ jobId }) => this.pollJob(jobId),
        error: () => {
          this.errorMessage.set('Could not start the conversion. Please try again.');
          this.phase.set('failed');
        },
      });
  }

  private pollJob(jobId: string): void {
    this.statusMessage.set('Converting…');

    interval(POLL_INTERVAL_MS)
      .pipe(
        switchMap(() => this.conversionsApi.get(jobId)),
        takeWhile((job) => job.status === 'queued' || job.status === 'processing', true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (job) => {
          this.progress.set(job.progress);
          if (job.status === 'completed' && job.resultPatternId) {
            this.router.navigate(['/editor', job.resultPatternId], {
              queryParams: { converted: 1 },
            });
          } else if (job.status === 'failed') {
            this.errorMessage.set(job.error ?? 'Conversion failed.');
            this.phase.set('failed');
          }
        },
        error: () => {
          this.errorMessage.set('Lost connection while checking conversion progress.');
          this.phase.set('failed');
        },
      });
  }
}
