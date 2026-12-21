import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { beadColorsForConversion, bead3dSpecOf, buildAssemblyGuide } from '@hobbygrid/color';
import type { Pattern, Project } from '@hobbygrid/types';
import { decodeGrid } from '@hobbygrid/types';

import { loadImageFile } from '@app/core/browser/image-io';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';
import {
  type PiecePattern,
  piecePatternsOf,
  previewPieceFromPattern,
  projectMaterials,
} from '@app/domain/bead-3d/bead-3d-project';
import { photoToPieceContent } from '@app/domain/bead-3d/photo-to-piece';
import { beadCatalogueFor } from '@app/domain/pattern/pattern-rules';
import { Bead3dPreview } from '@app/shared/bead-3d/bead-3d-preview';
import { PatternThumbnail } from '@app/shared/pattern/pattern-thumbnail';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translateLocalized } from '@app/core/i18n/language';

/** Longest side a face photo is decoded at: plenty for a 100-bead piece. */
const PHOTO_MAX_SIDE = 800;

/**
 * A 3D fuse-bead project: its pieces (each an ordinary pattern, opened in
 * the editor), a rotatable preview built from their current pixel art, the
 * beads to buy for the whole build, and a link to the printable assembly
 * guide. A piece can be filled from a photo here.
 */
@Component({
  selector: 'sc-bead-3d-project',
  standalone: true,
  imports: [TranslatePipe, RouterLink, Bead3dPreview, PatternThumbnail, EmptyState],
  templateUrl: './bead-3d-project.component.html',
  styleUrl: './bead-3d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bead3dProjectComponent {
  /** Bound from the `:id` route param. */
  readonly id = input.required<string>();

  private readonly projectsApi = inject(ProjectsApiService);
  private readonly patternsApi = inject(PatternsApiService);

  protected readonly project = signal<Project | null>(null);
  protected readonly patterns = signal<Pattern[]>([]);
  protected readonly loading = signal(true);
  protected readonly busyPieceId = signal<string | null>(null);
  protected readonly message = signal<string | null>(null);

  protected readonly spec = computed(() => this.project()?.bead3d ?? bead3dSpecOf(this.patterns()));
  protected readonly pieces = computed(() => piecePatternsOf(this.patterns()));
  protected readonly previewPieces = computed(() => this.pieces().map(previewPieceFromPattern));
  protected readonly materials = computed(() => projectMaterials(this.pieces()));
  protected readonly summary = computed(() => {
    const spec = this.spec();
    if (!spec) return '';
    const guide = buildAssemblyGuide(spec);
    return translateLocalized(guide.summaryI18n, guide.summary);
  });

  constructor() {
    // Loading sets signals, so this effect may write them.
    effect(() => void this.load(this.id()), { allowSignalWrites: true });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const [project, patterns] = await Promise.all([
        firstValueFrom(this.projectsApi.get(id)),
        firstValueFrom(this.patternsApi.listForProject(id)),
      ]);
      this.project.set(project);
      this.patterns.set(patterns);
    } finally {
      this.loading.set(false);
    }
  }

  /** Fills a piece from a photo, keeping its outline (doorway, slots, steps) as it is. */
  async fillFromPhoto(entry: PiecePattern, event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;
    const { pattern } = entry;
    this.busyPieceId.set(pattern.id);
    this.message.set(null);
    try {
      const photo = await loadImageFile(file, PHOTO_MAX_SIDE);
      const rows = decodeGrid(pattern.grid, pattern.width);
      let occupied = rows.map((row) => Array.from(row, (c) => c >= 0));
      if (!occupied.some((row) => row.some(Boolean))) {
        occupied = rows.map((row) => Array.from(row, () => true));
      }
      const colors = beadColorsForConversion(beadCatalogueFor(pattern.meta));
      const content = photoToPieceContent(photo, pattern.width, pattern.height, occupied, colors);
      const updated = await firstValueFrom(this.patternsApi.update(pattern.id, content));
      this.patterns.update((list) => list.map((p) => (p.id === updated.id ? updated : p)));
      this.message.set(
        `${pattern.name} now shows your photo in ${content.palette.length} colours.`,
      );
    } catch {
      this.message.set(`Couldn't use that photo for ${pattern.name}.`);
    } finally {
      this.busyPieceId.set(null);
    }
  }

  protected beadsIn(entry: PiecePattern): number {
    let n = 0;
    for (const row of decodeGrid(entry.pattern.grid, entry.pattern.width)) {
      for (const c of row) if (c >= 0) n++;
    }
    return n;
  }
}
