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

import { estimateMaterial, materialColumnLabel } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { backstitchLengthByIndex, decodeGrid, partialThreadByIndex } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { SettingsStore } from '@app/core/settings/settings.store';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import type { RenderMode } from '@app/domain/pattern/pattern-rules';
import {
  boardPegsFor,
  boldLineInterval,
  cellNoun,
  defaultRenderMode,
  paletteNote,
  PATTERN_TYPE_LABELS,
  patternLattice,
  patternStitch,
  physicalUnit,
  renderModesFor,
  stitchOptions,
  usesBeads,
} from '@app/domain/pattern/pattern-rules';
import { hoursRemaining, patternStats } from '@app/domain/pattern/pattern-stats';
import { decodeProgress } from '@app/domain/pattern/progress';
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

const VIEW_MODES: SegmentedToggleOption<RenderMode>[] = [
  { value: 'symbol', label: 'Chart' },
  { value: 'x-stitch', label: 'Stitched' },
  { value: 'block', label: 'Block' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'bead', label: 'Bead' },
  { value: 'seed-bead', label: 'Beads' },
  { value: 'number', label: 'Numbers' },
  { value: 'paint-by-number', label: 'Paint #' },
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
  ],
  templateUrl: './pattern-view.component.html',
  styleUrl: './pattern-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatternViewComponent {
  /** Bound from the `:id` route param. */
  readonly id = input.required<string>();

  private readonly patternsApi = inject(PatternsApiService);
  private readonly confirmer = inject(ConfirmService);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);

  /** Chart views for this pattern: beads (and their symbols/numbers) on a staggered lattice. */
  protected readonly viewModes = computed(() => {
    const p = this.pattern();
    const allowed = p ? renderModesFor(p.type, p.meta) : null;
    return allowed
      ? VIEW_MODES.filter((o) => allowed.includes(o.value))
      : VIEW_MODES.filter((o) => o.value !== 'seed-bead' && o.value !== 'number');
  });
  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly cellNoun = cellNoun;

  protected readonly pattern = signal<Pattern | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly busy = signal(false);
  protected readonly mode = signal<RenderMode>('symbol');
  protected readonly zoom = signal(100);
  protected readonly showProgress = signal(true);

  /** Square grid, or bead weaving's peyote/brick lattice. */
  protected readonly lattice = computed(() => {
    const p = this.pattern();
    return p ? patternLattice(p.type, p.meta) : patternLattice('cross_stitch');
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

  protected readonly hoursLeft = computed(() => {
    const stats = this.stats();
    return stats ? hoursRemaining(stats, this.settings.stitchesPerHour()) : 0;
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

  /** Bold guides at each pegboard edge for fuse beads, every 10 cells otherwise. */
  protected readonly boldEvery = computed(() => {
    const p = this.pattern();
    return p ? boldLineInterval(p.type, p.meta) : 10;
  });

  /** Fuse beads: pegs along one side of the pegboard; null for other crafts. */
  protected readonly boardPegs = computed(() => {
    const p = this.pattern();
    return p && usesBeads(p.type) ? boardPegsFor(p.meta) : null;
  });

  protected readonly buyLabel = computed(() => {
    const p = this.pattern();
    return p ? materialColumnLabel(p.type) : null;
  });

  protected readonly legendRows = computed<LegendRow[]>(() => {
    const p = this.pattern();
    const stats = this.stats();
    if (!p || !stats) return [];
    const lineLengths = backstitchLengthByIndex(p.meta.backstitches, p.palette.length);
    const partials = partialThreadByIndex(p.meta.partialStitches, p.palette.length);
    return (
      p.palette
        .map((entry, i) => ({
          entry,
          count: stats.perColor[i] ?? 0,
          extra: lineLengths[i] + partials[i],
          buy: estimateMaterial(p.type, stats.perColor[i] ?? 0, {
            fabricCount: p.meta.fabricCount,
            strands: this.settings.strands(),
            backstitchLength: lineLengths[i],
            partialStitches: partials[i],
          })?.quantity,
        }))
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
    try {
      const pattern = await firstValueFrom(this.patternsApi.get(id));
      this.pattern.set(pattern);
      this.mode.set(defaultRenderMode(pattern.type, 'read'));
    } catch {
      this.notFound.set(true);
    } finally {
      this.loading.set(false);
    }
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

  print(): void {
    globalThis.print?.();
  }
}
