import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map, startWith, tap } from 'rxjs';

import {
  BEAD_CATALOGUES,
  canvasMeshLabel,
  craftProfile,
  DEFAULT_BEAD_CATALOGUE_ID,
  DEFAULT_GROUT_COLOR,
  DEFAULT_GROUT_MM,
  DEFAULT_QUILT_SQUARE_IN,
  DEFAULT_TILE_SIZE_MM,
  formatInches,
  BASEPLATE_SIZES,
  DEFAULT_BASEPLATE_STUDS,
  MOSAIC_MATERIAL_OPTIONS,
  mosaicSizeLabel,
  MOSAIC_MATERIALS,
  MOSAIC_TILE_SIZES_MM,
  OxsError,
  type OxsChart,
  QUILT_SQUARE_SIZES_IN,
  readOxs,
} from '@hobbygrid/color';
import {
  BeadStitch,
  BoardShape,
  DRILL_SHAPES,
  DRILL_SIZE_FOR_SHAPE,
  type DrillShape,
  encodeGrid,
  GroutColor,
  GROUT_COLOR_VALUES,
  KnitMethod,
  Pattern,
  PatternType,
  Project,
  MosaicMaterial,
} from '@hobbygrid/types';

import { translate, translateLocalized } from '@app/core/i18n/language';
import { SettingsStore } from '@app/core/settings/settings.store';
import { paletteFromOxs, skippedCount } from '@app/domain/pattern/oxs-import';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';
import {
  canvasMeshOptions,
  CRAFT_CHOICES,
  gaugeLabels,
  PATTERN_TYPE_LABELS,
  boardShapeOptions,
  shapedBoardSize,
  sizingMeta,
  stitchOptions,
  styleLabel,
  worksInRounds,
} from '@app/domain/pattern/pattern-rules';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { Modal } from '@app/shared/ui/modal/modal';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/**
 * Square pegboards people commonly have: Perler's large board (29 x 29,
 * 841 pegs) and Hama's small Midi (14 x 14, 196 pegs), small Mini (28 x 28,
 * 784 pegs) and large Mini (57 x 57, 3,249 pegs) boards.
 */
const BOARD_PRESETS = [
  { pegs: 29, label: '29 × 29 (large, 5 mm)' },
  { pegs: 14, label: '14 × 14 (small, 5 mm)' },
  { pegs: 57, label: '57 × 57 (large, mini beads)' },
  { pegs: 28, label: '28 × 28 (small, mini beads)' },
];

@Component({
  selector: 'sc-projects-list',
  standalone: true,
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    RouterLink,
    TitleCasePipe,
    Button,
    EmptyState,
    Modal,
  ],
  templateUrl: './projects-list.component.html',
  styleUrl: './projects-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsListComponent {
  private readonly projectsApi = inject(ProjectsApiService);
  private readonly patternsApi = inject(PatternsApiService);
  private readonly router = inject(Router);
  private readonly settings = inject(SettingsStore);

  /** Crafts for the type menu: crochet's styles grouped under it. */
  protected readonly craftChoices = CRAFT_CHOICES;
  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly styleName = (type: PatternType) =>
    styleLabel(type) ?? PATTERN_TYPE_LABELS[type];

  protected readonly projects = signal<Project[]>([]);
  protected readonly loading = signal(true);
  protected readonly createForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected readonly expandedProjectId = signal<string | null>(null);
  protected readonly patternsByProject = signal<Record<string, Pattern[]>>({});
  protected readonly newPatternProjectId = signal<string | null>(null);
  protected readonly importing = signal(false);
  protected readonly importMessage = signal<string | null>(null);
  protected readonly importedPatternId = signal<string | null>(null);
  protected readonly newPatternForm = new FormGroup({
    name: new FormControl('New pattern', { nonNullable: true, validators: [Validators.required] }),
    type: new FormControl<PatternType>('cross_stitch', { nonNullable: true }),
    width: new FormControl(40, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    height: new FormControl(40, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    // Physical sizing: fabric count applies to cross-stitch/color-by-number,
    // drill size (mm) to diamond - only one is relevant per pattern type, see template.
    fabricCount: new FormControl(this.settings.fabricCount(), {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    drillSizeMm: new FormControl(this.settings.drillSizeMm(), {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0.1)],
    }),
    drillShape: new FormControl<DrillShape>('square', { nonNullable: true }),
    // Fuse beads: the bead line (sets bead size and colours) and the pegboard.
    beadCatalogueId: new FormControl(DEFAULT_BEAD_CATALOGUE_ID, { nonNullable: true }),
    boardPegs: new FormControl(29, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(200)],
    }),
    // Knitting and crochet: the gauge swatch (per 10 cm; reset to each craft's
    // default when the type changes) and flat or in the round.
    stitchGauge: new FormControl(craftProfile('knit_colorwork').defaultGauge?.stitches ?? 20, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(100)],
    }),
    rowGauge: new FormControl(craftProfile('knit_colorwork').defaultGauge?.rows ?? 28, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(100)],
    }),
    knitMethod: new FormControl<KnitMethod>('flat', { nonNullable: true }),
    // Canvas crafts: holes per inch; reset to the craft's usual mesh when the type changes.
    meshCount: new FormControl<number | null>(null),
    // Fuse beads: square boards (tiled) or one hexagon/round board, sized by pegs across.
    boardShape: new FormControl<BoardShape>('square', { nonNullable: true }),
    pegsAcross: new FormControl(31, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(3), Validators.max(199)],
    }),
    // Bead weaving: peyote or brick.
    beadStitch: new FormControl<BeadStitch>('peyote', { nonNullable: true }),
    // Mosaics: material (#59), tile size, grout gap and grout colour; baseplate for bricks.
    mosaicMaterial: new FormControl<MosaicMaterial>('tile', { nonNullable: true }),
    baseplateStuds: new FormControl(DEFAULT_BASEPLATE_STUDS, { nonNullable: true }),
    tileSizeMm: new FormControl(DEFAULT_TILE_SIZE_MM, { nonNullable: true }),
    groutMm: new FormControl(DEFAULT_GROUT_MM, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(10)],
    }),
    groutColor: new FormControl<GroutColor>(DEFAULT_GROUT_COLOR, { nonNullable: true }),
    // Pixel quilts: finished square size.
    quiltSquareIn: new FormControl(DEFAULT_QUILT_SQUARE_IN, { nonNullable: true }),
  });

  protected readonly tileSizes = MOSAIC_TILE_SIZES_MM;
  protected readonly mosaicMaterials = MOSAIC_MATERIAL_OPTIONS;
  protected readonly baseplateSizes = BASEPLATE_SIZES;
  /** The chosen mosaic material: tile size and grout only apply to some materials. */
  protected readonly newPatternMosaic = toSignal(
    this.newPatternForm.controls.mosaicMaterial.valueChanges.pipe(
      startWith(this.newPatternForm.controls.mosaicMaterial.value),
      map((material) => MOSAIC_MATERIALS[material]),
      // Each material starts at its own piece size and gap (a rhinestone isn't 20 mm).
      tap((spec) => {
        const controls = this.newPatternForm.controls;
        if (!spec.sizesMm.includes(controls.tileSizeMm.value) && spec.id !== 'tile') {
          controls.tileSizeMm.setValue(spec.defaultSizeMm);
        } else if (spec.id === 'tile' && !this.tileSizes.includes(controls.tileSizeMm.value)) {
          controls.tileSizeMm.setValue(DEFAULT_TILE_SIZE_MM);
        }
      }),
    ),
    { initialValue: MOSAIC_MATERIALS.tile },
  );
  /** "3.9 mm (SS16)": piece sizes for materials that offer a choice. */
  protected readonly mosaicSizeLabel = mosaicSizeLabel;
  protected readonly groutColors = GROUT_COLOR_VALUES;
  protected readonly quiltSquares = QUILT_SQUARE_SIZES_IN.map((inches) => ({
    value: inches,
    label: `${formatInches(inches)}" finished (cut ${formatInches(inches + 0.5)}")`,
  }));
  /** Pegboard shapes for fuse beads (square, hexagon, round). */
  protected readonly boardShapes = boardShapeOptions('fuse_bead');
  /** The chosen board shape: hexagon and round boards are sized by pegs across instead of W x H. */
  protected readonly newPatternBoardShape = toSignal(
    this.newPatternForm.controls.boardShape.valueChanges.pipe(
      startWith(this.newPatternForm.controls.boardShape.value),
    ),
    { requireSync: true },
  );

  protected readonly beadLines = BEAD_CATALOGUES;
  /** Which sizing fields the new-pattern form shows: fabric count, drill size or bead line. */
  protected readonly newPatternSizing = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
      map((type) => craftProfile(type).sizing),
    ),
    { requireSync: true },
  );
  /** Stitches for the chosen craft (peyote, brick); empty for square-grid crafts. */
  protected readonly newPatternStitches = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
      map((type) => stitchOptions(type)),
    ),
    { requireSync: true },
  );

  /** Gauge field labels for the chosen type: stitches, C2C tiles or filet blocks. */
  protected readonly newPatternGauge = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
      map((type) => gaugeLabels(type)),
    ),
    { requireSync: true },
  );
  /** Whether the chosen type can be worked in the round (knitting, tapestry crochet). */
  protected readonly newPatternRounds = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
      map((type) => worksInRounds(type)),
    ),
    { requireSync: true },
  );
  /** Common square pegboards, by pegs along a side (from Perler and Hama). */
  protected readonly boardPresets = BOARD_PRESETS;
  /** Canvas meshes the chosen craft is sold in (needlepoint, latch hook). */
  protected readonly meshOptions = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
      map((type) => canvasMeshOptions(type)),
    ),
    { requireSync: true },
  );
  private readonly newPatternType = toSignal(
    this.newPatternForm.controls.type.valueChanges.pipe(
      startWith(this.newPatternForm.controls.type.value),
    ),
    { requireSync: true },
  );
  /** "Canvas mesh (holes per inch)", or "Stitches per inch" for punch needle. */
  protected readonly meshFieldLabel = computed(() => {
    const unit = craftProfile(this.newPatternType()).canvas?.meshUnit;
    return unit ? unit.charAt(0).toUpperCase() + unit.slice(1) : 'Canvas mesh (holes per inch)';
  });
  protected meshLabel(mesh: number): string {
    return canvasMeshLabel(this.newPatternType(), mesh);
  }

  constructor() {
    this.newPatternForm.controls.type.valueChanges.subscribe((type) =>
      this.newPatternForm.controls.meshCount.setValue(
        craftProfile(type).canvas?.defaultMesh ?? null,
      ),
    );
    // Each gauge-sized craft starts from its own default gauge.
    this.newPatternForm.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      const gauge = craftProfile(type).defaultGauge;
      if (gauge)
        this.newPatternForm.patchValue({ stitchGauge: gauge.stitches, rowGauge: gauge.rows });
    });
    this.refresh();
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      const projects = await firstValueFrom(this.projectsApi.list());
      this.projects.set(projects);
    } finally {
      this.loading.set(false);
    }
  }

  async createProject(): Promise<void> {
    if (this.createForm.invalid) return;
    const name = this.createForm.controls.name.value;
    await firstValueFrom(this.projectsApi.create({ name }));
    this.createForm.reset();
    await this.refresh();
  }

  async deleteProject(id: string): Promise<void> {
    await firstValueFrom(this.projectsApi.remove(id));
    await this.refresh();
  }

  async toggleExpand(projectId: string): Promise<void> {
    if (this.expandedProjectId() === projectId) {
      this.expandedProjectId.set(null);
      return;
    }
    this.expandedProjectId.set(projectId);
    if (!this.patternsByProject()[projectId]) {
      const patterns = await firstValueFrom(this.patternsApi.listForProject(projectId));
      this.patternsByProject.update((byProject) => ({ ...byProject, [projectId]: patterns }));
    }
  }

  openNewPattern(projectId: string): void {
    this.newPatternProjectId.set(projectId);
  }

  closeNewPattern(): void {
    this.newPatternProjectId.set(null);
    this.importMessage.set(null);
    this.importedPatternId.set(null);
  }

  /**
   * Opens an Open Cross Stitch file as a new cross-stitch pattern in the
   * chosen project. Stitches Hobbygrid can't hold yet (part stitches, knots,
   * beads) are counted and the count is shown before the pattern opens.
   */
  async importChart(input: HTMLInputElement): Promise<void> {
    const projectId = this.newPatternProjectId();
    const file = input.files?.[0];
    input.value = '';
    if (!projectId || !file) return;
    this.importing.set(true);
    this.importMessage.set(null);
    this.importedPatternId.set(null);
    try {
      let chart: OxsChart;
      try {
        chart = readOxs(await file.text());
      } catch (error) {
        this.importMessage.set(
          error instanceof OxsError
            ? translateLocalized(error.text)
            : translate("That file couldn't be read as a chart."),
        );
        return;
      }
      const name = chart.title || file.name.replace(/\.[^.]+$/, '') || translate('Imported chart');
      const meta = sizingMeta('cross_stitch', {
        fabricCount: chart.stitchesPerInch ?? this.settings.fabricCount(),
        drillSizeMm: this.settings.drillSizeMm(),
      });
      const pattern = await firstValueFrom(
        this.patternsApi.create({
          projectId,
          name,
          type: 'cross_stitch',
          width: chart.width,
          height: chart.height,
          palette: paletteFromOxs(chart),
          meta: chart.backstitches.length ? { ...meta, backstitches: chart.backstitches } : meta,
        }),
      );
      await firstValueFrom(this.patternsApi.update(pattern.id, { grid: encodeGrid(chart.grid) }));
      const skipped = skippedCount(chart);
      if (skipped === 0) {
        this.closeNewPattern();
        await this.router.navigate(['/editor', pattern.id]);
        return;
      }
      this.importedPatternId.set(pattern.id);
      this.importMessage.set(
        translate(
          skipped === 1
            ? 'Imported. {n} item (a part stitch, knot, bead or off-grid backstitch) has no place in a Hobbygrid chart yet and was left out.'
            : 'Imported. {n} items (part stitches, knots, beads or off-grid backstitches) have no place in a Hobbygrid chart yet and were left out.',
          { n: skipped },
        ),
      );
    } catch {
      this.importMessage.set(translate('Could not create the pattern. Please try again.'));
    } finally {
      this.importing.set(false);
    }
  }

  protected readonly drillShapes: readonly DrillShape[] = DRILL_SHAPES;
  protected readonly drillShapeLabels: Record<DrillShape, string> = {
    square: 'Square drills',
    round: 'Round drills',
  };

  /** Square drills are usually 2.5 mm and round ones 2.8 mm: follow the shape. */
  setDrillShape(shape: DrillShape): void {
    this.newPatternForm.controls.drillShape.setValue(shape);
    this.newPatternForm.controls.drillSizeMm.setValue(DRILL_SIZE_FOR_SHAPE[shape]);
  }

  async createPattern(): Promise<void> {
    const projectId = this.newPatternProjectId();
    if (!projectId || this.newPatternForm.invalid) return;

    const {
      name,
      type,
      width,
      height,
      fabricCount,
      drillSizeMm,
      drillShape,
      stitchGauge,
      rowGauge,
      knitMethod,
      meshCount,
      pegsAcross,
      ...craft
    } = this.newPatternForm.getRawValue();
    // One hexagon or round board: its grid follows from the pegs across.
    const board = shapedBoardSize(type, craft.boardShape, pegsAcross);
    const size = board ?? { width, height };
    const meta = sizingMeta(
      type,
      { fabricCount, drillSizeMm },
      board
        ? { ...craft, meshCount: meshCount ?? undefined, boardPegs: board.width }
        : { ...craft, meshCount: meshCount ?? undefined },
      { stitchGauge, rowGauge, knitMethod },
    );
    const drills = craftProfile(type).sizing === 'drill-size' ? { drillShape } : {};
    const pattern = await firstValueFrom(
      this.patternsApi.create({ projectId, name, type, ...size, meta: { ...meta, ...drills } }),
    );
    this.closeNewPattern();
    await this.router.navigate(['/editor', pattern.id]);
  }

  /** Copies a pattern into the same project and refreshes that project's list. */
  async duplicatePattern(projectId: string, patternId: string): Promise<void> {
    await firstValueFrom(this.patternsApi.duplicate(patternId));
    const patterns = await firstValueFrom(this.patternsApi.listForProject(projectId));
    this.patternsByProject.update((byProject) => ({ ...byProject, [projectId]: patterns }));
    await this.refresh();
  }

  openPattern(patternId: string): void {
    this.router.navigate(['/editor', patternId]);
  }

  openConverter(projectId: string): void {
    this.router.navigate(['/converter', projectId]);
  }
}
