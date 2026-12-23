import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  HostListener,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  colorsPerRow,
  compatibleCatalogues,
  convertPattern,
  craftProfile,
  CraftProfile,
  floatCheck,
  MOSAIC_MATERIALS,
  mosaicSettings,
  wordChartLayoutFor,
  writeOxs,
} from '@hobbygrid/color';
import {
  backstitchLength,
  BeadCatalogue,
  BoardPaper,
  catalogueLabel,
  ConfettiBlock,
  confettiMap,
  ExportResponse,
  isDmcColor,
  KnitMethod,
  PrintPaper,
} from '@hobbygrid/types';

import { downloadBlob } from '@app/core/browser/download';
import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { SettingsStore } from '@app/core/settings/settings.store';
import { ExportApiService } from '@app/data-access/export-api.service';
import { EditorAction, resolveShortcut, SHORTCUTS } from '@app/domain/editor/shortcuts';
import {
  PIXEL_ART_SCALES,
  pixelArtFileName,
  pixelArtImage,
  type PixelArtScale,
} from '@app/domain/export/pixel-art';
import { defaultPaperForLocale, PRINT_PAPER_OPTIONS } from '@app/domain/export/print-paper';
import { encodePng } from '@app/core/browser/image-io';
import type { EditorTool } from '@app/domain/editor/tools';
import { isLineTool, isPartialTool } from '@app/domain/editor/tools';
import { measureText, SUPPORTED_CHARACTERS } from '@app/domain/grid/pixel-font';
import { Symmetry } from '@app/domain/grid/shapes';
import {
  beadCatalogueFor,
  boardSideFor,
  boldLineInterval,
  cellAspectFor,
  cellNoun,
  colorworkChecks,
  countsConfetti,
  gaugeFor,
  groutMmFor,
  hasPartialStitches,
  colorLimit,
  gaugeLabels,
  legendTitle,
  worksInRounds,
  paintsRegions,
  isShapedBoard,
  paletteNote,
  patternBoardShape,
  patternLattice,
  physicalUnit,
  printsBoardPages,
  offersFusedView,
  renderModesFor,
  tileStyleFor,
  usesBeads,
} from '@app/domain/pattern/pattern-rules';
import {
  beadName,
  DELTA_E_HINT,
  formatDeltaE,
  matchQualityTone,
} from '@app/domain/pattern/bead-substitutes';
import { beadStructure } from '@app/domain/pattern/bead-structure';
import { BeadColorSearchComponent } from '@app/shared/bead-color-search/bead-color-search.component';
import { GridCanvas, GridCanvasTool } from '@app/shared/canvas/grid-canvas';
import {
  CellPosition,
  DARK_GRID_THEME,
  GridTheme,
  LIGHT_GRID_THEME,
  RenderMode,
} from '@app/shared/canvas/grid-render-math';
import { DmcThreadSearchComponent } from '@app/shared/dmc-thread-search/dmc-thread-search.component';
import { Badge } from '@app/shared/ui/badge/badge';
import { Button } from '@app/shared/ui/button/button';
import { ColorPicker } from '@app/shared/ui/color-picker/color-picker';
import { IconButton } from '@app/shared/ui/icon-button/icon-button';
import { Legend } from '@app/shared/ui/legend/legend';
import { Modal } from '@app/shared/ui/modal/modal';
import { PaletteGrid } from '@app/shared/ui/palette-grid/palette-grid';
import { Progress } from '@app/shared/ui/progress/progress';
import {
  SegmentedToggle,
  SegmentedToggleOption,
} from '@app/shared/ui/segmented-toggle/segmented-toggle';
import { SizeReadout } from '@app/shared/ui/size-readout/size-readout';
import { Slider } from '@app/shared/ui/slider/slider';
import { Toolbar } from '@app/shared/ui/toolbar/toolbar';
import { WordChart } from '@app/shared/ui/word-chart/word-chart';

import { BEGINNER_TOOLS, BeginnerEditor } from './beginner-editor.component';
import { EditorStore } from './editor.store';
import { translate, translateOptions } from '@app/core/i18n/language';
import { darkestColor } from '@app/domain/grid/auto-outline';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

const DRAW_TOOLS: SegmentedToggleOption<EditorTool>[] = [
  { value: 'paint', label: 'Paint' },
  { value: 'erase', label: 'Erase' },
  { value: 'fill', label: 'Fill' },
  { value: 'pick', label: 'Pick' },
  { value: 'text', label: 'Text' },
];

const SHAPE_TOOLS: SegmentedToggleOption<EditorTool>[] = [
  { value: 'line', label: 'Line' },
  { value: 'rect', label: 'Box' },
  { value: 'rect-fill', label: 'Box ■' },
  { value: 'ellipse', label: 'Oval' },
  { value: 'ellipse-fill', label: 'Oval ●' },
];

const LINE_TOOLS: SegmentedToggleOption<EditorTool>[] = [
  { value: 'backstitch', label: 'Backstitch' },
  { value: 'backstitch-erase', label: 'Remove line' },
];

const PARTIAL_TOOLS: SegmentedToggleOption<EditorTool>[] = [
  { value: 'half-stitch', label: 'Half ⁄' },
  { value: 'quarter-stitch', label: 'Quarter ◸' },
];

const MODE_OPTIONS: SegmentedToggleOption<RenderMode>[] = [
  { value: 'x-stitch', label: 'X-Stitch' },
  { value: 'block', label: 'Block' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'bead', label: 'Bead' },
  { value: 'fused', label: 'Fused' },
  { value: 'pile', label: 'Pile' },
  { value: 'seed-bead', label: 'Seed bead' },
  { value: 'tile', label: 'Tile' },
  { value: 'symbol', label: 'Symbol' },
  { value: 'number', label: 'Number' },
  { value: 'paint-by-number', label: 'Paint #' },
  { value: 'filet', label: 'Filet' },
];

const SYMMETRY_OPTIONS: SegmentedToggleOption<Symmetry>[] = [
  { value: 'none', label: 'Off' },
  { value: 'vertical', label: 'Left↔Right' },
  { value: 'horizontal', label: 'Top↕Bottom' },
  { value: 'both', label: 'Both' },
];

type WorkMode = 'design' | 'stitch';

const WORK_MODE_OPTIONS: SegmentedToggleOption<WorkMode>[] = [
  { value: 'design', label: 'Design' },
  { value: 'stitch', label: 'Stitch' },
];

const KNIT_METHOD_OPTIONS: SegmentedToggleOption<KnitMethod>[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'round', label: 'In the round' },
];

const ZOOM_STEP = 25;

/** Fetch fresh export download links this long before the current ones expire. */
const EXPORT_LINK_REFRESH_MARGIN_MS = 60_000;
/** Never poll faster than this, even if the links are already (nearly) expired. */
const EXPORT_LINK_MIN_REFRESH_MS = 5_000;
/** Stay well inside setTimeout's 32-bit limit for very long configured lifetimes. */
const EXPORT_LINK_MAX_REFRESH_MS = 24 * 60 * 60_000;

/** The colourwork check's heading, per verb: "Will it knit?" */
const CHECK_TITLE: Record<CraftProfile['verb'], string> = {
  stitch: 'Will it stitch?',
  paint: 'Will it paint?',
  place: 'Will it place?',
  knit: 'Will it knit?',
  crochet: 'Will it crochet?',
  knot: 'Will it knot?',
  punch: 'Will it punch?',
};

/** "Rows count from the bottom, as knitted." */
const ROWS_NOTE: Record<CraftProfile['verb'], string> = {
  stitch: 'Rows count from the bottom, as stitched.',
  paint: 'Rows count from the bottom, as painted.',
  place: 'Rows count from the bottom, as placed.',
  knit: 'Rows count from the bottom, as knitted.',
  crochet: 'Rows count from the bottom, as crocheted.',
  knot: 'Rows count from the bottom, as knotted.',
  punch: 'Rows count from the bottom, as punched.',
};

@Component({
  selector: 'sc-editor',
  standalone: true,
  imports: [
    TranslatePipe,
    Badge,
    BeadColorSearchComponent,
    BeginnerEditor,
    Button,
    ColorPicker,
    DmcThreadSearchComponent,
    GridCanvas,
    IconButton,
    Legend,
    Modal,
    PaletteGrid,
    Progress,
    SegmentedToggle,
    SizeReadout,
    Slider,
    Toolbar,
    WordChart,
  ],
  providers: [EditorStore],
  templateUrl: './editor.component.html',
  styleUrl: './editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorComponent {
  /** Bound from the `:id` route param via withComponentInputBinding(). */
  readonly id = input.required<string>();
  /** Optional `?mode=stitch` query param (also bound via withComponentInputBinding) opens straight into stitching mode. */
  readonly mode = input<string | undefined>(undefined);
  /** `?converted=1`, set by the photo converter: show what it did and what to try next. */
  readonly converted = input<string | undefined>(undefined);

  protected readonly store = inject(EditorStore);
  private readonly canvas = viewChild(GridCanvas);
  private readonly confirmer = inject(ConfirmService);
  private readonly exportApi = inject(ExportApiService);
  private readonly settings = inject(SettingsStore);
  private readonly beginner = inject(BeginnerModeStore);

  /** "Show all tools" was pressed in beginner mode on this visit. */
  protected readonly showAllTools = signal(false);
  /** Beginner mode: the simplified editor (bigger buttons, fewer tools). */
  protected readonly simplified = computed(() => this.beginner.enabled() && !this.showAllTools());

  /** Canvas theme from Settings; null lets the canvas follow the OS light/dark setting. */
  protected readonly canvasTheme = computed<GridTheme | null>(() => {
    const preference = this.settings.canvasTheme();
    return preference === 'light'
      ? LIGHT_GRID_THEME
      : preference === 'dark'
        ? DARK_GRID_THEME
        : null;
  });

  protected readonly drawTools = translateOptions(DRAW_TOOLS);
  protected readonly shapeTools = translateOptions(SHAPE_TOOLS);
  protected readonly lineTools = translateOptions(LINE_TOOLS);
  protected readonly partialTools = translateOptions(PARTIAL_TOOLS);
  /** View modes that make sense for this pattern (beads on a staggered lattice get fewer). */
  protected readonly modeOptions = computed(() => {
    const allowed = renderModesFor(this.store.type(), this.store.meta());
    const fused = offersFusedView(this.store.type(), this.store.meta());
    return translateOptions(
      allowed
        ? MODE_OPTIONS.filter((o) => allowed.includes(o.value))
        : MODE_OPTIONS.filter((o) => o.value !== 'seed-bead' && (o.value !== 'fused' || fused)),
    );
  });
  protected readonly symmetryOptions = translateOptions(SYMMETRY_OPTIONS);
  protected readonly workModeOptions = translateOptions(WORK_MODE_OPTIONS);
  protected readonly paperOptions = translateOptions(PRINT_PAPER_OPTIONS);
  /** Pixel art PNG (#59): 1, 4 or 8 image pixels per square. */
  protected readonly pixelArtScales = PIXEL_ART_SCALES;
  protected readonly pixelArtScale = signal<PixelArtScale>('1');
  protected readonly downloadingPixels = signal(false);
  protected readonly knitMethodOptions = translateOptions(KNIT_METHOD_OPTIONS);
  protected readonly shortcuts = SHORTCUTS;
  /** The font's non-alphanumeric characters, listed as a hint under the lettering box. */
  protected readonly cellNoun = cellNoun;
  protected readonly legendTitle = legendTitle;
  protected readonly lettering = SUPPORTED_CHARACTERS.replace(/[A-Z0-9 ]/g, '');

  protected readonly unitSize = computed(() =>
    physicalUnit(this.store.type(), this.store.meta(), {
      fabricCount: this.settings.fabricCount(),
      drillSizeMm: this.settings.drillSizeMm(),
    }),
  );

  /** Bold guides at each pegboard edge for fuse beads, every 10 cells otherwise. */
  protected readonly boldEvery = computed(() =>
    boldLineInterval(this.store.type(), this.store.meta()),
  );

  /** Square grid, or bead weaving's staggered peyote/brick lattice. */
  protected readonly lattice = computed(() => patternLattice(this.store.type(), this.store.meta()));
  /** Peyote, brick or loom word chart; null for crafts without one. */
  protected readonly wordChartLayout = computed(() =>
    wordChartLayoutFor(this.store.type(), this.store.meta()),
  );
  /**
   * Beads on a staggered lattice: no grid corners for backstitch lines, and
   * a quarter turn would swap peyote for brick, so those tools are hidden.
   */
  protected readonly staggered = computed(() => this.lattice().offset !== 'none');
  /** Fuse beads on one hexagon or round pegboard: no resizing, no word chart. */
  protected readonly shapedBoard = computed(() =>
    isShapedBoard(this.store.type(), this.store.meta()),
  );
  protected readonly boardShapeLabel = computed(() =>
    (patternBoardShape(this.store.type(), this.store.meta()) ?? '').replace('hexagon', 'hexagonal'),
  );
  /** Said beside the palette when its colours only approximate the material. */
  protected readonly paletteNote = computed(() => paletteNote(this.store.type()));

  /** Half and quarter stitches exist only for crafts that have them (cross-stitch). */
  protected readonly hasPartialStitches = computed(() => hasPartialStitches(this.store.type()));
  /** Paint-by-number patterns get the region tidy controls. */
  protected readonly paintsRegions = computed(() => paintsRegions(this.store.type()));

  /**
   * Confetti (lone stitches, each a thread change) for crafts where they
   * cost extra; null for crafts placed piece by piece. Recomputed on every
   * edit - one pass over the grid, a few ms on 300x300.
   */
  protected readonly confetti = computed(() =>
    countsConfetti(this.store.type())
      ? confettiMap(this.store.grid(), this.store.width(), this.store.height())
      : null,
  );
  /** Whether the heat map is drawn on the canvas. */
  protected readonly showConfetti = signal(false);
  /** The area picked from the worst-areas list, outlined on the canvas. */
  protected readonly confettiFocus = signal<ConfettiBlock | null>(null);
  /** What the canvas draws: the map while the toggle is on, otherwise nothing. */
  protected readonly confettiOverlay = computed(() =>
    this.showConfetti() ? this.confetti() : null,
  );
  /** "Confetti: 214 stitches, 3.1%" - the count as text, next to the toggle. */
  protected readonly confettiSummary = computed(() => {
    const map = this.confetti();
    if (!map) return null;
    const percent = (map.share * 100).toFixed(1);
    return translate(
      map.count === 1 ? 'Confetti: {n} stitch, {percent}%' : 'Confetti: {n} stitches, {percent}%',
      {
        n: map.count,
        percent,
      },
    );
  });
  /** The worst areas, in words, for the list under the toggle. */
  protected readonly confettiAreas = computed(() =>
    (this.confetti()?.worst ?? []).map((block) => ({
      block,
      label: translate(
        block.count === 1
          ? '{columns}, {rows}: {n} lone stitch'
          : '{columns}, {rows}: {n} lone stitches',
        {
          columns: span('Columns {from}–{to}', 'Column {from}', block.x, block.width),
          rows: span('rows {from}–{to}', 'row {from}', block.y, block.height),
          n: block.count,
        },
      ),
    })),
  );

  /** Pegs along a pegboard (fuse beads) or tiles along a sheet (mosaics); null otherwise. */
  protected readonly boardPegs = computed(() => boardSideFor(this.store.type(), this.store.meta()));

  /** Mosaics: grout gap for the size readout. */
  protected readonly groutMm = computed(() => groutMmFor(this.store.type(), this.store.meta()));

  /** Mosaics: how the tile view draws the grout. */
  protected readonly tileStyle = computed(() => tileStyleFor(this.store.type(), this.store.meta()));

  /**
   * Fuse beads: will it hold together once ironed? Beads fuse only where
   * their sides touch, so lone and corner-only beads fall off.
   */
  protected readonly beadCheck = computed(() => {
    if (!usesBeads(this.store.type())) return null;
    const { loose, pieces } = beadStructure(
      this.store.grid(),
      this.store.width(),
      this.store.height(),
    );
    const shown = loose
      .slice(0, 6)
      .map((c) => translate('column {x}, row {y}', { x: c.x + 1, y: c.y + 1 }));
    return {
      loose: loose.length,
      pieces,
      where: shown.join('; ') + (loose.length > shown.length ? '; …' : ''),
    };
  });

  /** One cell's width / height: from the gauge for knitting, square otherwise. */
  protected readonly cellAspect = computed(() =>
    cellAspectFor(this.store.type(), this.store.meta()),
  );

  /** Knitting: stitches and rows per 10 cm; null for crafts not sized by gauge. */
  protected readonly gauge = computed(() => gaugeFor(this.store.type(), this.store.meta()));

  /** Knitting: flat or in the round, for the row-by-row instructions. */
  protected readonly knitMethod = computed<KnitMethod | null>(() =>
    worksInRounds(this.store.type()) ? (this.store.meta().knitMethod ?? 'flat') : null,
  );

  /** Labels for the gauge fields: stitches, C2C tiles or filet blocks per 10 cm. */
  protected readonly gaugeText = computed(() => gaugeLabels(this.store.type()));

  /**
   * Crafts limited to fewer colours (filet: one thread) warn when the chart
   * uses more; filet instructions treat every colour as a filled block.
   */
  protected readonly colorLimitWarning = computed(() => {
    const limit = colorLimit(this.store.type());
    if (limit === null) return null;
    const used = new Set<number>();
    for (const row of this.store.grid()) for (const v of row) if (v >= 0) used.add(v);
    if (used.size <= limit) return null;
    return translate(
      'This chart uses {n} colours, but {craft} is worked in {limit}: every coloured square is a filled block and every empty square open mesh.',
      { n: used.size, craft: translate(craftProfile(this.store.type()).label), limit },
    );
  });

  /**
   * Stranded colourwork: will it knit comfortably? Floats (a colour carried
   * behind the work) longer than the limit snag, and rows with more than two
   * colours get thick and uneven. Rows count from the bottom, as knitted.
   */
  protected readonly knitCheck = computed(() => {
    const type = this.store.type();
    const checks = colorworkChecks(type);
    if (!checks) return null;
    // Tapestry crochet works over the carried yarn: no floats to check.
    const maxFloat =
      checks.maxFloat === null ? null : (this.store.meta().maxFloat ?? checks.maxFloat);
    const rows = this.store.grid();
    const palette = this.store.palette();
    const floats = maxFloat === null ? [] : floatCheck(rows, maxFloat);
    const busy = colorsPerRow(rows, checks.maxColorsPerRow);
    const symbol = (i: number) => palette[i]?.symbol ?? String(i + 1);
    const floatsShown = floats.slice(0, 6).map((f) =>
      translate('row {row}: {symbol} over {n} stitches from column {x}', {
        row: f.row,
        symbol: symbol(f.color),
        n: f.length,
        x: f.startX + 1,
      }),
    );
    const busyShown = busy.slice(0, 6).map((r) =>
      translate('row {row} ({n} colours: {list})', {
        row: r.row,
        n: r.colors.length,
        list: r.colors.map(symbol).join(', '),
      }),
    );
    const verb = craftProfile(type).verb;
    return {
      title: translate(CHECK_TITLE[verb]),
      rowsNote: translate(ROWS_NOTE[verb]),
      advice: translate(craftProfile(type).tooManyColorsAdvice ?? 'carry fewer colours there'),
      maxFloat,
      maxColors: checks.maxColorsPerRow,
      floats: floats.length,
      floatsWhere: floatsShown.join('; ') + (floats.length > floatsShown.length ? '; …' : ''),
      busyRows: busy.length,
      busyWhere: busyShown.join('; ') + (busy.length > busyShown.length ? '; …' : ''),
    };
  });

  /** The bead line a fuse-bead pattern draws its colours from. */
  protected readonly beadCatalogue = computed(() =>
    usesBeads(this.store.type()) ? beadCatalogueFor(this.store.meta()) : null,
  );
  /**
   * Building bricks, puzzle cubes and sticky notes only come in their own
   * colours (#59): the colour search offers those instead of DMC threads.
   */
  protected readonly mosaicCatalogue = computed<BeadCatalogue | null>(() => {
    if (craftProfile(this.store.type()).sizing !== 'tile-size') return null;
    const settings = mosaicSettings(this.store.meta());
    const material = MOSAIC_MATERIALS[settings.material];
    if (!material.colors) return null;
    return {
      id: `mosaic-${material.id}`,
      brand: material.colors[0]?.brand ?? material.label,
      line: material.label,
      beadSizeMm: settings.tileSizeMm,
      colors: [...material.colors],
    };
  });

  // ---- Switch bead brand ------------------------------------------------------

  protected readonly deltaEHint = DELTA_E_HINT;
  protected readonly formatDeltaE = formatDeltaE;
  protected readonly beadName = beadName;
  protected readonly qualityTone = matchQualityTone;
  protected readonly colorLabel = catalogueLabel;

  /** Whether the "Switch bead brand" dialog is open. */
  protected readonly switchOpen = signal(false);
  protected readonly switchTargetId = signal<string | null>(null);
  /** What the last switch did, shown under the palette. */
  protected readonly switchMessage = signal<string | null>(null);

  /** Bead lines this pattern can move to: same bead size, so the same pegboards. */
  protected readonly switchOptions = computed(() => {
    const current = this.beadCatalogue();
    return current ? compatibleCatalogues(current) : [];
  });

  protected readonly switchTarget = computed(
    () => this.switchOptions().find((c) => c.id === this.switchTargetId()) ?? null,
  );

  /** What switching would do to each palette colour, before anything changes. */
  protected readonly switchPreview = computed(() => {
    const target = this.switchTarget();
    if (!target) return null;
    const palette = this.store.palette();
    const conversion = convertPattern(
      palette.map((entry) => entry.color),
      target,
    );
    return {
      target,
      conversion,
      rows: conversion.steps.map((step) => ({ entry: palette[step.from], step })),
      merges: conversion.merges.map((merge) => ({
        color: merge.color,
        symbols: merge.from.map((i) => palette[i].symbol),
      })),
    };
  });

  openSwitch(): void {
    this.switchTargetId.set(this.switchOptions()[0]?.id ?? null);
    this.switchMessage.set(null);
    this.switchOpen.set(true);
  }

  closeSwitch(): void {
    this.switchOpen.set(false);
  }

  confirmSwitch(): void {
    const target = this.switchTarget();
    const from = this.beadCatalogue();
    if (!target || !from) return;
    if (this.store.switchBeadLine(target)) {
      this.switchMessage.set(
        translate('Switched to {to} beads. Undo brings back the {from} colours.', {
          to: target.line,
          from: from.line,
        }),
      );
    }
    this.switchOpen.set(false);
  }

  protected readonly paletteDmcCodes = computed(() =>
    this.store.palette().flatMap((entry) => (isDmcColor(entry.color) ? [entry.color.code] : [])),
  );

  protected readonly workMode = computed<WorkMode>(() =>
    this.store.stitchMode() ? 'stitch' : 'design',
  );

  /** What the canvas should treat pointer input as (cursor + click-vs-drag behaviour). */
  protected readonly canvasTool = computed<GridCanvasTool>(() =>
    this.store.stitchMode() ? 'stitch' : this.store.tool(),
  );

  protected readonly selectedEntry = computed(() => {
    const index = this.store.selectedPaletteIndex();
    return index === null ? null : (this.store.palette()[index] ?? null);
  });

  /** Line count and total length for the sidebar, in cm on the pattern's fabric. */
  protected readonly backstitchSummary = computed(() => {
    const lines = this.store.backstitches();
    const cells = lines.reduce((sum, line) => sum + backstitchLength(line), 0);
    const cm = Math.round((cells * 2.54) / this.unitSize());
    return { lines: lines.length, cm };
  });

  /** Half and quarter stitch counts for the sidebar. */
  protected readonly partialSummary = computed(() => {
    let halves = 0;
    let quarters = 0;
    for (const stitch of this.store.partialStitches()) {
      if (stitch.part.startsWith('half')) halves++;
      else quarters++;
    }
    return { halves, quarters, total: halves + quarters };
  });

  protected readonly stampSize = computed(() => measureText(this.store.stampText()));

  protected readonly convertedNoteDismissed = signal(false);
  protected readonly showConvertedNote = computed(
    () => this.converted() === '1' && !this.convertedNoteDismissed() && !this.store.loading(),
  );
  /** What the converter's clean-up changed, in words, or null when it didn't run. */
  protected readonly conversionCleanupText = computed(() => {
    const report = this.store.meta().conversionCleanup;
    if (!report) return null;
    const n = (count: number, one: string, many: string) =>
      translate(count === 1 ? one : many, { n: count });
    const parts = [
      n(report.strayStitchesRemoved, '{n} stray stitch recolored', '{n} stray stitches recolored'),
      n(report.colorsMerged, '{n} rarely used color merged', '{n} rarely used colors merged'),
    ];
    if (report.regionsMerged !== undefined) {
      parts.push(n(report.regionsMerged, '{n} tiny area merged', '{n} tiny areas merged'));
    }
    return translate('Clean up: {parts}.', { parts: parts.join(translate(', ')) });
  });

  /** Result of the last Tidy action, shown under its buttons. */
  protected readonly tidyMessage = signal<string | null>(null);

  protected readonly replaceTarget = signal<number | null>(null);

  protected readonly exporting = signal(false);
  protected readonly exportResult = signal<ExportResponse | null>(null);
  protected readonly exportError = signal<string | null>(null);
  private exportRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  /** Pegboard crafts (fuse beads) can print one real-size page per board. */
  protected readonly showBoardPages = computed(() =>
    printsBoardPages(this.store.type(), this.store.meta()),
  );
  protected readonly boardPagesOpen = signal(false);
  protected readonly boardPaper = signal<BoardPaper>('a4');
  protected readonly boardPaperOptions: SegmentedToggleOption<BoardPaper>[] = translateOptions([
    { value: 'a4', label: 'A4' },
    { value: 'letter', label: 'US Letter' },
  ]);
  protected readonly downloadingBoards = signal(false);
  protected readonly boardPagesError = signal<string | null>(null);
  /** Page size for the printable chart PDF; starts from the browser's locale. */
  protected readonly exportPaper = signal<PrintPaper>(
    defaultPaperForLocale(typeof navigator === 'undefined' ? undefined : navigator.language),
  );
  /** The paper the shown export was made for. */
  protected readonly exportedPaperLabel = signal('A4');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearExportRefresh());
    effect(
      () => {
        const id = this.id();
        if (!id) return;
        const startInStitchMode = this.mode() === 'stitch';
        this.store.load(id).then(() => {
          if (startInStitchMode) this.store.setStitchMode(true);
        });
      },
      // store.load() writes several signals (loading, pattern data, default
      // render mode) after its internal await - Angular disallows signal
      // writes inside an effect by default even across a microtask boundary.
      { allowSignalWrites: true },
    );
  }

  toggleConfetti(): void {
    const show = !this.showConfetti();
    this.showConfetti.set(show);
    if (!show) this.confettiFocus.set(null);
  }

  /** Shows the heat map, outlines the area and scrolls the canvas to centre it. */
  focusConfettiArea(block: ConfettiBlock): void {
    this.showConfetti.set(true);
    this.confettiFocus.set(block);
    this.canvas()?.scrollToCell(block.x + block.width / 2, block.y + block.height / 2);
  }

  /** Knitting: the longest float the colourwork check allows. */
  setMaxFloat(value: string): void {
    const n = Math.round(Number(value));
    if (Number.isFinite(n) && n >= 1 && n <= 100) this.store.updateKnitSettings({ maxFloat: n });
  }

  /** Knitting: stitches or rows per 10 cm from the knitter's swatch. */
  setGauge(key: 'stitchGauge' | 'rowGauge', value: string): void {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0 && n <= 100) this.store.updateKnitSettings({ [key]: n });
  }

  setKnitMethod(method: KnitMethod): void {
    this.store.updateKnitSettings({ knitMethod: method });
  }

  onCellEdit(cell: CellPosition): void {
    this.store.applyTool(cell.x, cell.y);
  }

  setWorkMode(mode: WorkMode): void {
    this.store.setStitchMode(mode === 'stitch');
  }

  /** Picking a drawing tool always leaves stitching mode, so the click does what the tool says. */
  /** Outline thread chosen in the Tidy panel; null means the darkest colour. */
  protected readonly outlineColor = signal<number | null>(null);
  protected readonly outlineAll = signal(false);
  protected readonly outlineFabric = signal(true);
  protected readonly outlineThread = computed(() => {
    const chosen = this.outlineColor();
    const palette = this.store.palette();
    return chosen !== null && chosen < palette.length ? chosen : darkestColor(palette);
  });

  /** Backstitch along the edges between shapes, in one thread, as one undo step. */
  addOutline(): void {
    const paletteIndex = this.outlineThread();
    if (paletteIndex < 0) return;
    const added = this.store.addOutline({
      paletteIndex,
      strength: this.outlineAll() ? 'all' : 'strong',
      againstFabric: this.outlineFabric(),
    });
    this.tidyMessage.set(
      added === 0
        ? translate('No edges to outline with these settings.')
        : translate(added === 1 ? 'Added {n} outline line.' : 'Added {n} outline lines.', {
            n: added,
          }),
    );
  }

  tidyStrays(): void {
    const changed = this.store.removeStrayStitches();
    this.tidyMessage.set(
      changed === 0
        ? translate('No stray stitches found.')
        : translate(
            changed === 1
              ? 'Recolored {n} stray stitch to match its neighbours.'
              : 'Recolored {n} stray stitches to match their neighbours.',
            { n: changed },
          ),
    );
  }

  tidyRareColors(value: string): void {
    const min = Number(value);
    if (!Number.isFinite(min) || min < 1) return;
    const merged = this.store.mergeRareColors(min);
    this.tidyMessage.set(
      merged === 0
        ? translate('Every color is used for at least {n} stitches.', { n: min })
        : translate(
            merged === 1
              ? 'Merged {n} rarely used color into the closest one.'
              : 'Merged {n} rarely used colors into the closest ones.',
            { n: merged },
          ),
    );
  }

  tidySmallAreas(value: string): void {
    const min = Number(value);
    if (!Number.isFinite(min) || min < 2) return;
    const merged = this.store.mergeSmallAreas(min);
    this.tidyMessage.set(
      merged === 0
        ? translate('No areas smaller than {n} cells.', { n: min })
        : translate(
            merged === 1
              ? 'Merged {n} small area into its neighbours.'
              : 'Merged {n} small areas into their neighbours.',
            { n: merged },
          ),
    );
  }

  selectTool(tool: EditorTool): void {
    this.store.setTool(tool);
    this.store.setStitchMode(false);
  }

  applyResize(widthValue: string, heightValue: string): void {
    const width = Math.max(1, Math.round(Number(widthValue)));
    const height = Math.max(1, Math.round(Number(heightValue)));
    if (Number.isFinite(width) && Number.isFinite(height)) {
      this.store.resize(width, height);
    }
  }

  onReplaceTargetChange(value: string): void {
    this.replaceTarget.set(value === '' ? null : Number(value));
  }

  applyReplace(): void {
    const from = this.store.selectedPaletteIndex();
    const to = this.replaceTarget();
    if (from === null || to === null || from === to) return;
    this.store.replaceColor(from, to);
    this.replaceTarget.set(null);
  }

  deleteSelectedColor(): void {
    const index = this.store.selectedPaletteIndex();
    if (index === null) return;
    const count = this.store.legendRows()[index]?.count ?? 0;
    if (
      count > 0 &&
      !this.confirmer.confirm(
        translate('Delete this color and erase its {n} stitches?', { n: count }),
      )
    )
      return;
    this.store.deleteColor(index);
  }

  resetProgress(): void {
    if (this.confirmer.confirm(translate('Clear all stitching progress for this pattern?')))
      this.store.resetProgress();
  }

  save(): void {
    this.store.save();
  }

  /**
   * Downloads the chart as pixel art (#59): one block of colour per square,
   * empty squares transparent, made here in the browser - no server export.
   */
  async downloadPixelArt(): Promise<void> {
    const width = this.store.width();
    const height = this.store.height();
    if (width <= 0 || height <= 0) return;
    this.downloadingPixels.set(true);
    try {
      const image = pixelArtImage(
        this.store.grid(),
        width,
        height,
        this.store.palette(),
        Number(this.pixelArtScale()),
      );
      const blob = await encodePng(image);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = pixelArtFileName(this.store.name(), image.width / width);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      this.downloadingPixels.set(false);
    }
  }

  /** The chart as an Open Cross Stitch file, for other cross-stitch programs and apps. */
  downloadOxs(): void {
    const xml = writeOxs({
      title: this.store.name() || 'Pattern',
      width: this.store.width(),
      height: this.store.height(),
      palette: this.store.palette(),
      grid: this.store.grid(),
      backstitches: this.store.backstitches(),
      fabricCount: this.store.meta().fabricCount,
    });
    downloadBlob(
      `${this.store.name() || 'pattern'}.oxs`,
      new Blob([xml], { type: 'application/xml' }),
    );
  }

  async exportPattern(): Promise<void> {
    const patternId = this.store.patternId();
    if (!patternId) return;

    this.exporting.set(true);
    this.exportError.set(null);
    try {
      const paper = this.exportPaper();
      const result = await firstValueFrom(this.exportApi.create(patternId, paper));
      this.exportedPaperLabel.set(
        PRINT_PAPER_OPTIONS.find((option) => option.value === paper)?.label ?? paper,
      );
      this.showExport(patternId, result);
    } catch {
      this.exportError.set(translate('Could not generate the export. Please try again.'));
    } finally {
      this.exporting.set(false);
    }
  }

  openBoardPages(): void {
    this.boardPagesError.set(null);
    this.boardPagesOpen.set(true);
  }

  closeBoardPages(): void {
    this.boardPagesOpen.set(false);
    this.boardPagesError.set(null);
  }

  async downloadBoardPages(): Promise<void> {
    const patternId = this.store.patternId();
    if (!patternId) return;

    const paper = this.boardPaper();
    this.downloadingBoards.set(true);
    this.boardPagesError.set(null);
    try {
      const pdf = await firstValueFrom(this.exportApi.boardPages(patternId, paper));
      downloadBlob(`${this.store.name() || 'pattern'} - boards (${paper}).pdf`, pdf);
      this.boardPagesOpen.set(false);
    } catch {
      this.boardPagesError.set(translate('Could not generate the board pages. Please try again.'));
    } finally {
      this.downloadingBoards.set(false);
    }
  }

  closeExport(): void {
    this.clearExportRefresh();
    this.exportResult.set(null);
    this.exportError.set(null);
  }

  private showExport(patternId: string, result: ExportResponse): void {
    this.exportResult.set(result);
    this.scheduleExportRefresh(patternId, result.expiresAt);
  }

  /**
   * The download links are signed and expire (15 minutes by default). While
   * the export dialog stays open, swap in fresh links shortly before the old
   * ones stop working, so a link clicked late still downloads. Nothing keeps
   * the links once the dialog closes; the next export gets new ones.
   */
  private scheduleExportRefresh(patternId: string, expiresAt: string): void {
    this.clearExportRefresh();
    const expiresInMs = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(expiresInMs)) return;
    const delay = Math.min(
      Math.max(expiresInMs - EXPORT_LINK_REFRESH_MARGIN_MS, EXPORT_LINK_MIN_REFRESH_MS),
      EXPORT_LINK_MAX_REFRESH_MS,
    );
    this.exportRefreshTimer = setTimeout(() => void this.refreshExportLinks(patternId), delay);
  }

  private async refreshExportLinks(patternId: string): Promise<void> {
    this.exportRefreshTimer = null;
    if (!this.exportResult()) return;
    try {
      const fresh = await firstValueFrom(this.exportApi.links(patternId));
      if (this.exportResult()) this.showExport(patternId, fresh);
    } catch {
      if (!this.exportResult()) return;
      this.exportResult.set(null);
      this.exportError.set(translate('The download links have expired. Please export again.'));
    }
  }

  private clearExportRefresh(): void {
    if (this.exportRefreshTimer !== null) clearTimeout(this.exportRefreshTimer);
    this.exportRefreshTimer = null;
  }

  /** Used by the route's canDeactivate guard. */
  canLeave(): boolean {
    return (
      !this.store.dirty() ||
      this.confirmer.confirm(translate('You have unsaved changes. Leave without saving?'))
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.dirty()) event.preventDefault();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (isTypingTarget(event.target)) return;
    const action = resolveShortcut(event);
    if (!action) return;
    event.preventDefault();
    this.run(action);
  }

  private run(action: EditorAction): void {
    switch (action.type) {
      case 'undo':
        return this.store.undo();
      case 'redo':
        return this.store.redo();
      case 'save':
        return this.save();
      case 'tool':
        // D/Q (half/quarter stitch) only exist for cross-stitch patterns, like their buttons.
        if (isPartialTool(action.tool) && !hasPartialStitches(this.store.type())) return;
        // Backstitch lines run between grid corners, which a staggered bead lattice doesn't have.
        if (isLineTool(action.tool) && this.staggered()) return;
        // Beginner mode's shortcuts reach only the tools it shows.
        if (this.simplified() && !BEGINNER_TOOLS.some((t) => t.tool === action.tool)) return;
        return this.selectTool(action.tool);
      case 'toggle-highlight': {
        const index = this.store.selectedPaletteIndex();
        if (index !== null) this.store.toggleHighlight(index);
        return;
      }
      case 'toggle-stitch-mode':
        if (this.simplified()) return;
        return this.store.setStitchMode(!this.store.stitchMode());
      case 'zoom':
        return this.store.setZoomPercent(this.store.zoomPercent() + action.direction * ZOOM_STEP);
      case 'clear-highlight':
        return this.store.clearHighlight();
    }
  }
}

/** "Columns 41–50" (1-based, inclusive), or "Column 50" for a one-cell-wide edge block; templates take {from} and {to}. */
function span(plural: string, singular: string, start: number, length: number): string {
  return length === 1
    ? translate(singular, { from: start + 1 })
    : translate(plural, { from: start + 1, to: start + length });
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}
