import { TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import {
  c2cRowStarts,
  colorLetter,
  estimateMaterial,
  formatMaterialQuantity,
  GROUT_COLOR_HEX,
  materialColumnLabel,
  mosaicSettings,
  quiltSquareFor,
  writtenInstructions,
  wordChartLayoutFor,
  COLOR_VISION_OPTIONS,
  type ColorVision,
  confusableColors,
  simulateColorVision,
} from '@hobbygrid/color';
import type { GroutColor, KnitMethod, PaletteEntry, Pattern } from '@hobbygrid/types';
import {
  catalogueLabel,
  backstitchLengthByIndex,
  decodeGrid,
  partialThreadByIndex,
} from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { SettingsStore } from '@app/core/settings/settings.store';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { PatternSyncService } from '@app/data-access/pattern-sync.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { quiltGuide, sheetGuide } from '@app/domain/pattern/craft-guides';
import type { RenderMode } from '@app/domain/pattern/pattern-rules';
import {
  boardSideFor,
  boldLineInterval,
  cellAspectFor,
  cellNoun,
  defaultRenderMode,
  gaugeFor,
  hasMirrorView,
  instructionsSpec,
  groutMmFor,
  hasPaceEstimate,
  legendTitle,
  paletteNote,
  PATTERN_TYPE_LABELS,
  patternLattice,
  patternStitch,
  physicalUnit,
  offersFusedView,
  renderModesFor,
  stitchOptions,
  tileStyleFor,
} from '@app/domain/pattern/pattern-rules';
import { hoursRemaining, patternStats } from '@app/domain/pattern/pattern-stats';
import { decodeProgress } from '@app/domain/pattern/progress';
import { ShareDialogComponent } from './share-dialog/share-dialog.component';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { Legend, LegendRow } from '@app/shared/ui/legend/legend';
import {
  SegmentedToggle,
  SegmentedToggleOption,
} from '@app/shared/ui/segmented-toggle/segmented-toggle';
import { SizeReadout } from '@app/shared/ui/size-readout/size-readout';
import { Slider } from '@app/shared/ui/slider/slider';
import { WordChart } from '@app/shared/ui/word-chart/word-chart';
import { ProjectJournalComponent } from '@app/shared/project-journal/project-journal.component';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translateOptions, translate } from '@app/core/i18n/language';

const VIEW_MODES: SegmentedToggleOption<RenderMode>[] = [
  { value: 'symbol', label: 'Chart' },
  { value: 'x-stitch', label: 'Stitched' },
  { value: 'block', label: 'Block' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'bead', label: 'Bead' },
  { value: 'fused', label: 'Fused' },
  { value: 'pile', label: 'Pile' },
  { value: 'seed-bead', label: 'Beads' },
  { value: 'number', label: 'Numbers' },
  { value: 'tile', label: 'Tile' },
  { value: 'paint-by-number', label: 'Paint #' },
  { value: 'filet', label: 'Filet' },
];

const KNIT_METHOD_OPTIONS: SegmentedToggleOption<KnitMethod>[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'round', label: 'In the round' },
];

const GROUT_OPTIONS: SegmentedToggleOption<GroutColor>[] = [
  { value: 'white', label: 'White' },
  { value: 'grey', label: 'Grey' },
  { value: 'black', label: 'Black' },
];

/**
 * Read-only pattern page: a chart to look at, print or share on screen, with
 * the legend, shopping quantities and progress - without editor tools in
 * the way. Editing and stitching happen in the editor (linked from here).
 */
@Component({
  selector: 'sc-pattern-view',
  standalone: true,
  imports: [
    RouterLink,
    Button,
    EmptyState,
    GridCanvas,
    Legend,
    SegmentedToggle,
    SizeReadout,
    Slider,
    WordChart,
    ShareDialogComponent,
    TitleCasePipe,
    ProjectJournalComponent,
    TranslatePipe,
  ],
  templateUrl: './pattern-view.component.html',
  styleUrl: './pattern-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatternViewComponent {
  /** Bound from the `:id` route param. */
  readonly id = input.required<string>();

  private readonly patternsApi = inject(PatternsApiService);
  private readonly patternSync = inject(PatternSyncService);
  private readonly confirmer = inject(ConfirmService);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly colorSetsApi = inject(ColorSetsApiService);

  protected readonly knitMethodOptions = translateOptions(KNIT_METHOD_OPTIONS);
  /** Chart views for this pattern: beads (and their symbols/numbers) on a staggered lattice. */
  protected readonly viewModes = computed(() => {
    const p = this.pattern();
    const allowed = p ? renderModesFor(p.type, p.meta) : null;
    const fused = p ? offersFusedView(p.type, p.meta) : false;
    return translateOptions(
      allowed
        ? VIEW_MODES.filter((o) => allowed.includes(o.value))
        : VIEW_MODES.filter(
            (o) =>
              o.value !== 'seed-bead' && o.value !== 'number' && (o.value !== 'fused' || fused),
          ),
    );
  });
  protected readonly groutOptions = translateOptions(GROUT_OPTIONS);
  protected readonly groutHex = GROUT_COLOR_HEX;
  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly cellNoun = cellNoun;
  protected readonly legendTitle = legendTitle;

  protected readonly pattern = signal<Pattern | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly busy = signal(false);
  protected readonly mode = signal<RenderMode>('symbol');
  protected readonly zoom = signal(100);
  protected readonly showProgress = signal(true);
  /** The Mirror (as ironed) toggle; display only, never saved. */
  protected readonly mirrored = signal(false);
  /** Knitting and tapestry crochet: flat or in the round; starts at the pattern's own setting. */
  protected readonly knitMethod = signal<KnitMethod>('flat');
  /** C2C: number each diagonal on the chart, where its row starts. */
  protected readonly showRowNumbers = signal(true);
  /** Result of "Save colours as a set", announced politely. */
  protected readonly colorSetMessage = signal('');

  /** Square grid, or bead weaving's peyote/brick lattice. */
  protected readonly lattice = computed(() => {
    const p = this.pattern();
    return p ? patternLattice(p.type, p.meta) : patternLattice('cross_stitch');
  });
  /** Peyote, brick or loom word chart; null for crafts without one. */
  /** Colour-vision preview: the chart as someone with that vision would see it. */
  protected readonly colorVisionOptions = COLOR_VISION_OPTIONS;
  protected readonly colorVision = signal<ColorVision>('normal');
  protected readonly shownPalette = computed(() => {
    const p = this.pattern();
    const vision = this.colorVision();
    if (!p) return [];
    if (vision === 'normal') return p.palette;
    return p.palette.map((entry) => ({
      ...entry,
      color: { ...entry.color, hex: simulateColorVision(entry.color.hex, vision) },
    }));
  });
  /** "310 Black", or a custom colour's own name. */
  protected colorLabel(entry: PaletteEntry): string {
    return catalogueLabel(entry.color);
  }

  /** Colours that look alike with the chosen colour vision, closest first. */
  protected readonly confusable = computed(() => {
    const p = this.pattern();
    const vision = this.colorVision();
    return p && vision !== 'normal' ? confusableColors(p.palette, vision).slice(0, 12) : [];
  });
  protected readonly wordChartLayout = computed(() => {
    const p = this.pattern();
    return p ? wordChartLayoutFor(p.type, p.meta) : null;
  });

  /** "Peyote" / "Brick" for bead weaving; null otherwise. */
  protected readonly stitchLabel = computed(() => {
    const p = this.pattern();
    const id = p ? patternStitch(p.type, p.meta) : null;
    return p && id ? (stitchOptions(p.type).find((o) => o.value === id)?.label ?? null) : null;
  });

  protected readonly paletteNote = computed(() => {
    const p = this.pattern();
    return p ? paletteNote(p.type) : null;
  });
  /** Mosaics: grout colour the tile view shows (starts from the pattern's own). */
  protected readonly groutColor = signal<GroutColor>('grey');
  protected readonly sharing = signal(false);

  protected readonly grid = computed(() => {
    const p = this.pattern();
    return p ? decodeGrid(p.grid, p.width) : [];
  });

  protected readonly progress = computed(() => {
    const p = this.pattern();
    if (!this.showProgress() || !p?.meta.progress) return null;
    return decodeProgress(p.meta.progress, p.width, p.height);
  });

  protected readonly stats = computed(() => {
    const p = this.pattern();
    return p ? patternStats(p) : null;
  });

  /** Hours left at the pace from Settings; null for crafts where a per-cell pace means nothing. */
  protected readonly hoursLeft = computed(() => {
    const p = this.pattern();
    const stats = this.stats();
    if (!p || !stats || !hasPaceEstimate(p.type)) return null;
    return hoursRemaining(stats, this.settings.stitchesPerHour());
  });

  protected readonly unitSize = computed(() => {
    const p = this.pattern();
    return p
      ? physicalUnit(p.type, p.meta, {
          fabricCount: this.settings.fabricCount(),
          drillSizeMm: this.settings.drillSizeMm(),
        })
      : this.settings.fabricCount();
  });

  /** One cell's width / height: from the gauge for knitting, square otherwise. */
  protected readonly cellAspect = computed(() => {
    const p = this.pattern();
    return p ? cellAspectFor(p.type, p.meta) : 1;
  });

  /** Knitting: rows per 10 cm, for the finished size. */
  protected readonly rowGauge = computed(() => {
    const p = this.pattern();
    return p ? (gaugeFor(p.type, p.meta)?.rows ?? null) : null;
  });

  /** Whether the craft can be worked in the round, so the flat / in the round choice shows. */
  protected readonly roundsPossible = computed(() => {
    const p = this.pattern();
    return p ? (instructionsSpec(p.type)?.rounds ?? false) : false;
  });

  /** C2C: instructions go diagonal by diagonal, and the chart can number them. */
  protected readonly hasDiagonals = computed(() => {
    const p = this.pattern();
    return p ? instructionsSpec(p.type)?.layout === 'diagonals' : false;
  });

  /** C2C row numbers at the start of each diagonal, when shown. */
  protected readonly rowNumberLabels = computed(() => {
    const p = this.pattern();
    if (!p || !this.hasDiagonals() || !this.showRowNumbers()) return [];
    return c2cRowStarts(p.width, p.height).map((s) => ({ x: s.x, y: s.y, text: String(s.row) }));
  });

  /**
   * Knitting and crochet: the chart written out in working order (rows, C2C
   * diagonals or filet mesh, as the craft's profile says), with a key from
   * letters to colours (filet: the one thread). Null for crafts without
   * written instructions.
   */
  protected readonly instructions = computed(() => {
    const p = this.pattern();
    if (!p) return null;
    const written = writtenInstructions(p.type, this.grid(), this.knitMethod());
    if (!written) return null;
    const used = new Set(written.lines.flatMap((line) => line.colors));
    const entries = written.colorKey
      ? p.palette.filter((entry) => used.has(entry.index))
      : p.palette.slice(0, 1);
    const key = entries.map((entry) => ({
      letter: written.colorKey ? colorLetter(entry.index) : 'Thread',
      hex: entry.color.hex,
      label: catalogueLabel(entry.color),
    }));
    return { heading: written.heading, notes: written.notes, rows: written.lines, key };
  });

  /** Bold guides at each pegboard edge for fuse beads, every 10 cells otherwise. */
  protected readonly boldEvery = computed(() => {
    const p = this.pattern();
    return p ? boldLineInterval(p.type, p.meta) : 10;
  });

  /** Fuse beads can be shown flipped left-right, as the piece lies when ironed from the back. */
  protected readonly canMirror = computed(() => {
    const p = this.pattern();
    return p ? hasMirrorView(p.type) : false;
  });

  /** Pegs along a pegboard (fuse beads) or tiles along a sheet (mosaics); null otherwise. */
  protected readonly boardPegs = computed(() => {
    const p = this.pattern();
    return p ? boardSideFor(p.type, p.meta) : null;
  });

  /** Mosaics: grout gap for the size readout. */
  protected readonly groutMm = computed(() => {
    const p = this.pattern();
    return p ? groutMmFor(p.type, p.meta) : 0;
  });

  /** Mosaics: how the tile view draws the grout, in the chosen colour; null otherwise. */
  protected readonly tileStyle = computed(() => {
    const p = this.pattern();
    return p ? tileStyleFor(p.type, p.meta, this.groutColor()) : null;
  });

  /** Mosaics: the sheet map. */
  protected readonly sheetGuide = computed(() => {
    const p = this.pattern();
    return p ? sheetGuide(p, this.grid()) : null;
  });

  /** Pixel quilts: cutting list and piecing order. */
  protected readonly quiltGuide = computed(() => {
    const p = this.pattern();
    const stats = this.stats();
    return p && stats ? quiltGuide(p, this.grid(), stats.perColor) : null;
  });

  protected readonly buyLabel = computed(() => {
    const p = this.pattern();
    return p ? materialColumnLabel(p.type, p.meta) : null;
  });

  protected readonly legendRows = computed<LegendRow[]>(() => {
    const p = this.pattern();
    const stats = this.stats();
    if (!p || !stats) return [];
    const lineLengths = backstitchLengthByIndex(p.meta.backstitches, p.palette.length);
    const partials = partialThreadByIndex(p.meta.partialStitches, p.palette.length);
    return (
      p.palette
        .map((entry, i) => {
          const estimate = estimateMaterial(p.type, stats.perColor[i] ?? 0, {
            fabricCount: p.meta.fabricCount,
            meshCount: p.meta.meshCount,
            strands: this.settings.strands(),
            backstitchLength: lineLengths[i],
            partialStitches: partials[i],
            tileSizeMm: mosaicSettings(p.meta).tileSizeMm,
            mosaicMaterial: p.meta.mosaicMaterial,
            quiltSquareIn: quiltSquareFor(p.meta),
          });
          return {
            entry,
            count: stats.perColor[i] ?? 0,
            extra: lineLengths[i] + partials[i],
            buy: estimate?.quantity,
            buyText: estimate ? formatMaterialQuantity(estimate) : undefined,
          };
        })
        // Colors used only for backstitch or partial stitches still belong in the legend.
        .filter((row) => row.count > 0 || row.extra > 0)
        .map(({ extra: _unused, ...row }) => row)
    );
  });

  constructor() {
    effect(
      () => {
        const id = this.id();
        if (id) this.load(id);
      },
      { allowSignalWrites: true },
    );
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.notFound.set(false);
    let loaded: Pattern;
    try {
      loaded = await firstValueFrom(this.patternsApi.get(id));
      this.pattern.set(loaded);
      this.mode.set(defaultRenderMode(loaded.type, 'read'));
      this.knitMethod.set(loaded.meta.knitMethod ?? 'flat');
      this.groutColor.set(mosaicSettings(loaded.meta).groutColor);
    } catch {
      this.notFound.set(true);
      return;
    } finally {
      this.loading.set(false);
    }
    // Stitches marked offline and not sent yet are this pattern's latest progress.
    const pending = await this.patternSync.withPendingChanges(loaded);
    if (pending !== loaded && this.pattern()?.id === loaded.id) this.pattern.set(pending);
  }

  async duplicate(): Promise<void> {
    const p = this.pattern();
    if (!p) return;
    this.busy.set(true);
    try {
      const copy = await firstValueFrom(this.patternsApi.duplicate(p.id));
      await this.router.navigate(['/patterns', copy.id]);
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const p = this.pattern();
    if (!p || !this.confirmer.confirm(`Delete "${p.name}"? This can't be undone.`)) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.patternsApi.remove(p.id));
      await this.router.navigate(['/projects']);
    } finally {
      this.busy.set(false);
    }
  }

  /** Keeps this pattern's colours as one of "My colours", to convert other photos with. */
  async saveColorsAsSet(): Promise<void> {
    const p = this.pattern();
    if (!p) return;
    this.busy.set(true);
    try {
      const set = await firstValueFrom(this.colorSetsApi.fromPattern({ patternId: p.id }));
      this.colorSetMessage.set(
        `Saved ${set.colors.length} colours as "${set.name}" in My colours.`,
      );
    } catch {
      this.colorSetMessage.set(
        translate('The colours could not be saved as a set. Please try again.'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  print(): void {
    globalThis.print?.();
  }
}
